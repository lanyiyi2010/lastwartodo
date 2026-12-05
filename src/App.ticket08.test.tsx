import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import {
  STORAGE_KEY,
  addGoal,
  addRecurringTask,
  createInitialState,
  createProfile,
} from './domain/store';
import {
  GIST_API_BASE,
  GIST_SYNC_FILENAME,
  GIST_SYNC_STORAGE_KEY,
  serializeSyncedState,
} from './domain/sync';
import { createTestEnvironment } from './test/environment';
import { addQuickDailyTask, openProfileMenu } from './test/uiHelpers';

async function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') {
    return blob.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsText(blob);
  });
}

describe('Ticket 08 — Secret GitHub Gist Sync, Conflict Resolution Modal & JSON Backup UI', () => {
  const SECRET_PAT = 'ghp_uiTestSecretToken_ABC123XYZ';

  it('auto-creates a Secret Gist on first Sync Now, guarantees zero PAT leakage, and disconnects cleanly without deleting local data', async () => {
    const user = userEvent.setup();
    const initialNow = '2026-06-15T05:00:00.000Z';
    const preseeded = addRecurringTask(
      createInitialState(new Date(initialNow)),
      { title: 'Secret Tasks' },
      new Date(initialNow),
    );

    const requests: Array<{ url: string; method: string; body: string; auth: string | null }> = [];
    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      const body = typeof init?.body === 'string' ? init.body : '';
      requests.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body,
        auth: headers.get('Authorization'),
      });
      return new Response(
        JSON.stringify({
          id: 'secret-gist-9001',
          updated_at: '2026-06-15T05:00:10Z',
          public: false,
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const env = createTestEnvironment({
      initialNow,
      initialStorage: { [STORAGE_KEY]: JSON.stringify(preseeded) },
      fetchHandler: fetchSpy,
    });

    render(<App env={env} />);

    // Zero network requests when unconfigured
    expect(fetchSpy).not.toHaveBeenCalled();

    // Open Sync & Backup modal from header icon-only sync button
    const syncBtn = screen.getByRole('button', { name: /云同步状态：未连接/ });
    expect(syncBtn.textContent?.trim()).toBe('');
    await user.click(syncBtn);

    const dialog = screen.getByRole('dialog', { name: /云端同步与备份/ });
    const patInput = within(dialog).getByLabelText(/GitHub Personal Access Token/);
    expect(patInput).toHaveAttribute('type', 'password');
    await user.type(patInput, SECRET_PAT);

    // Leave Gist ID blank so first push auto-creates a Secret Gist
    await user.click(within(dialog).getByRole('button', { name: /立即同步/ }));

    await waitFor(() => {
      expect(requests).toHaveLength(1);
    });

    expect(requests[0].url).toBe(GIST_API_BASE);
    expect(requests[0].method).toBe('POST');
    expect(requests[0].auth).toBe(`Bearer ${SECRET_PAT}`);
    expect(requests[0].body).not.toContain(SECRET_PAT);
    const parsedBody = JSON.parse(requests[0].body) as {
      public: boolean;
      files: Record<string, { content: string }>;
    };
    expect(parsedBody.public).toBe(false);
    expect(parsedBody.files[GIST_SYNC_FILENAME]?.content).toContain('秘密任务');

    // PAT lives strictly in GIST_SYNC_STORAGE_KEY, never in STORAGE_KEY
    expect(env.storage.getItem(GIST_SYNC_STORAGE_KEY)).toContain(SECRET_PAT);
    expect(env.storage.getItem(GIST_SYNC_STORAGE_KEY)).toContain('secret-gist-9001');
    expect(env.storage.getItem(STORAGE_KEY)).not.toContain(SECRET_PAT);

    // UI shows synced status (green Cloud icon) & created Gist ID
    await waitFor(() => {
      const syncedBtn = screen.getByRole('button', { name: /云同步状态：已同步/ });
      expect(syncedBtn.className).toContain('accent-emerald');
      expect(syncedBtn.querySelector('.lucide-cloud')).not.toBeNull();
    });
    expect(within(dialog).getByDisplayValue('secret-gist-9001')).toBeInTheDocument();

    // Disconnect cleanly: clears sync storage, preserves local tasks, stops network calls
    await user.click(within(dialog).getByRole('button', { name: /断开连接/ }));
    expect(env.storage.getItem(GIST_SYNC_STORAGE_KEY)).toBeNull();
    expect(screen.getByRole('button', { name: /云同步状态：未连接/ })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /关闭/ }));
    expect(screen.getByText('秘密任务')).toBeInTheDocument();
  });

  it('triggers debounced auto-sync after local edits and shows Offline status on network error while keeping local edits saved', async () => {
    const user = userEvent.setup();
    const initialNow = '2026-06-15T05:00:00.000Z';
    const preseeded = addRecurringTask(
      createInitialState(new Date(initialNow)),
      { title: 'Radar Tasks' },
      new Date(initialNow),
    );

    let remoteContent = serializeSyncedState(preseeded);
    let remoteUpdatedAt = '2026-06-15T05:00:00Z';
    let patchCount = 0;
    let simulateOffline = false;

    const fetchSpy = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (simulateOffline) {
        throw new TypeError('Failed to fetch');
      }
      const method = init?.method ?? 'GET';
      if (method === 'GET') {
        return new Response(
          JSON.stringify({
            id: 'gist-auto-1',
            updated_at: remoteUpdatedAt,
            files: { [GIST_SYNC_FILENAME]: { content: remoteContent } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (method === 'PATCH') {
        patchCount += 1;
        const body = typeof init?.body === 'string' ? init.body : '';
        expect(body).not.toContain(SECRET_PAT);
        const parsed = JSON.parse(body) as { files: Record<string, { content: string }> };
        remoteContent = parsed.files[GIST_SYNC_FILENAME].content;
        remoteUpdatedAt = '2026-06-15T05:01:00Z';
        return new Response(
          JSON.stringify({ id: 'gist-auto-1', updated_at: remoteUpdatedAt }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Method Not Allowed', { status: 405 });
    });

    const env = createTestEnvironment({
      initialNow,
      syncDebounceMs: 250,
      initialStorage: {
        [STORAGE_KEY]: JSON.stringify(preseeded),
        [GIST_SYNC_STORAGE_KEY]: JSON.stringify({
          token: SECRET_PAT,
          gistId: 'gist-auto-1',
          autoSyncEnabled: true,
          lastSyncedRemoteUpdatedAt: remoteUpdatedAt,
          lastSyncedStateUpdatedAt: preseeded.updatedAt,
        }),
      },
      fetchHandler: fetchSpy,
    });

    render(<App env={env} />);

    // Advance clock and toggle task twice rapidly -> should debounce into a single PATCH
    act(() => {
      env.clock.advanceBy(10_000);
    });
    const checkbox = screen.getByRole('checkbox', { name: /雷达任务/ });
    await user.click(checkbox);
    act(() => {
      env.clock.advanceBy(5_000);
    });
    // Toggle theme right after -> rapid second edit within debounce window
    await user.click(screen.getByRole('button', { name: /切换浅色模式/ }));

    // Local storage already has the edits immediately
    expect(env.storage.getItem(STORAGE_KEY)).toContain('"theme":"light"');

    // Wait for debounced auto-sync to complete
    await waitFor(
      () => {
        expect(patchCount).toBe(1);
      },
      { timeout: 2000 },
    );
    expect(remoteContent).toContain('"theme": "light"');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /云同步状态：已同步/ })).toBeInTheDocument();
    });

    // Now simulate offline on next edit -> shows 离线 while local edit persists
    simulateOffline = true;
    act(() => {
      env.clock.advanceBy(15_000);
    });
    await user.click(screen.getByRole('button', { name: /切换暗黑战术模式/ }));

    expect(env.storage.getItem(STORAGE_KEY)).toContain('"theme":"dark"');
    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: /云同步状态：离线/ })).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
  });

  it('shows Conflict Resolution modal on diverged remote/local edits and supports Safe Merge, Pull Remote, and Overwrite Remote', async () => {
    const user = userEvent.setup();
    const t0 = new Date('2026-06-15T05:00:00.000Z');
    const t1 = new Date('2026-06-15T05:10:00.000Z');
    const t2 = new Date('2026-06-15T05:20:00.000Z');

    const base = addRecurringTask(createInitialState(t0), { title: 'Base Daily' }, t0);
    const localDiverged = addRecurringTask(base, { title: 'Local Only Task' }, t1);
    let remoteDiverged = addRecurringTask(base, { title: 'Remote Only Task' }, t1);
    remoteDiverged = createProfile(
      remoteDiverged,
      { name: '远端小号', homeServerId: 208, avatar: { kind: 'preset', presetId: 'aircraft' } },
      t1,
      { activate: false },
    );

    let gistContent = serializeSyncedState(remoteDiverged);
    let gistUpdatedAt = '2026-06-15T05:10:05Z';
    let patchCount = 0;

    const createConflictEnv = (localState = localDiverged) =>
      createTestEnvironment({
        initialNow: t2.toISOString(),
        initialStorage: {
          [STORAGE_KEY]: JSON.stringify(localState),
          [GIST_SYNC_STORAGE_KEY]: JSON.stringify({
            token: SECRET_PAT,
            gistId: 'gist-conflict-1',
            autoSyncEnabled: false,
            lastSyncedRemoteUpdatedAt: '2026-06-15T05:00:05Z',
            lastSyncedStateUpdatedAt: base.updatedAt,
          }),
        },
        fetchHandler: vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
          const method = init?.method ?? 'GET';
          if (method === 'GET') {
            return new Response(
              JSON.stringify({
                id: 'gist-conflict-1',
                updated_at: gistUpdatedAt,
                files: { [GIST_SYNC_FILENAME]: { content: gistContent } },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            );
          }
          if (method === 'PATCH') {
            patchCount += 1;
            const body = typeof init?.body === 'string' ? init.body : '';
            expect(body).not.toContain(SECRET_PAT);
            const parsed = JSON.parse(body) as { files: Record<string, { content: string }> };
            gistContent = parsed.files[GIST_SYNC_FILENAME].content;
            gistUpdatedAt = '2026-06-15T05:25:00Z';
            return new Response(
              JSON.stringify({ id: 'gist-conflict-1', updated_at: gistUpdatedAt }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            );
          }
          return new Response('Method Not Allowed', { status: 405 });
        }),
      });

    // --- 1. Safe Merge ---
    const envMerge = createConflictEnv();
    const { unmount: unmountMerge } = render(<App env={envMerge} />);

    await user.click(screen.getByRole('button', { name: /云同步|同步状态/ }));
    await user.click(
      within(screen.getByRole('dialog', { name: /云端同步与备份/ })).getByRole('button', {
        name: /立即同步/,
      }),
    );

    // Conflict modal appears with zero silent PATCHes
    const conflictDialog = await screen.findByRole('dialog', { name: /同步冲突/ });
    expect(patchCount).toBe(0);
    expect(within(conflictDialog).getByRole('button', { name: /安全合并/ })).toBeInTheDocument();
    expect(within(conflictDialog).getByRole('button', { name: /拉取云端/ })).toBeInTheDocument();
    expect(within(conflictDialog).getByRole('button', { name: /覆盖云端/ })).toBeInTheDocument();

    await user.click(within(conflictDialog).getByRole('button', { name: /安全合并/ }));

    await waitFor(() => {
      expect(patchCount).toBe(1);
      expect(screen.queryByRole('dialog', { name: /同步冲突/ })).not.toBeInTheDocument();
    });

    // Both tasks + remote profile preserved in UI!
    expect(screen.getByText('Base Daily')).toBeInTheDocument();
    expect(screen.getByText('Local Only Task')).toBeInTheDocument();
    expect(screen.getByText('Remote Only Task')).toBeInTheDocument();
    const profileMenu = await openProfileMenu(user);
    expect(
      within(profileMenu).getByRole('menuitemradio', { name: /切换到角色档案 远端小号/ }),
    ).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: /云同步状态：已同步/ })).toBeInTheDocument();
    unmountMerge();

    // --- 2. Pull Remote ---
    gistContent = serializeSyncedState(remoteDiverged);
    gistUpdatedAt = '2026-06-15T05:10:05Z';
    patchCount = 0;
    const envPull = createConflictEnv();
    const { unmount: unmountPull } = render(<App env={envPull} />);

    await user.click(screen.getByRole('button', { name: /云同步|同步状态/ }));
    await user.click(
      within(screen.getByRole('dialog', { name: /云端同步与备份/ })).getByRole('button', {
        name: /立即同步/,
      }),
    );
    const pullDialog = await screen.findByRole('dialog', { name: /同步冲突/ });
    await user.click(within(pullDialog).getByRole('button', { name: /拉取云端/ }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /同步冲突/ })).not.toBeInTheDocument();
    });
    expect(patchCount).toBe(0);
    expect(screen.getByText('Remote Only Task')).toBeInTheDocument();
    expect(screen.queryByText('Local Only Task')).not.toBeInTheDocument();
    unmountPull();

    // --- 3. Overwrite Remote ---
    gistContent = serializeSyncedState(remoteDiverged);
    gistUpdatedAt = '2026-06-15T05:10:05Z';
    patchCount = 0;
    const envOverwrite = createConflictEnv();
    render(<App env={envOverwrite} />);

    await user.click(screen.getByRole('button', { name: /云同步|同步状态/ }));
    await user.click(
      within(screen.getByRole('dialog', { name: /云端同步与备份/ })).getByRole('button', {
        name: /立即同步/,
      }),
    );
    const overwriteDialog = await screen.findByRole('dialog', { name: /同步冲突/ });
    await user.click(within(overwriteDialog).getByRole('button', { name: /覆盖云端/ }));

    await waitFor(() => {
      expect(patchCount).toBe(1);
      expect(screen.queryByRole('dialog', { name: /同步冲突/ })).not.toBeInTheDocument();
    });
    expect(gistContent).toContain('Local Only Task');
    expect(gistContent).not.toContain('Remote Only Task');
  });

  it('exports full versioned JSON backup strictly excluding PAT and imports backups with validation and clear error feedback', async () => {
    const user = userEvent.setup();
    const t0 = new Date('2026-06-15T05:00:00.000Z');
    let state = createInitialState(t0);
    state = addRecurringTask(state, { title: 'Exported Daily Task' }, t0);
    state = addGoal(state, { title: 'Exported Goal — Adam 5★' }, t0);

    const env = createTestEnvironment({
      initialNow: t0.toISOString(),
      initialStorage: {
        [STORAGE_KEY]: JSON.stringify(state),
        [GIST_SYNC_STORAGE_KEY]: JSON.stringify({
          token: SECRET_PAT,
          gistId: 'secret-gist-export-test',
          autoSyncEnabled: false,
        }),
      },
    });

    // Capture Blob passed to URL.createObjectURL and download filename during export
    let capturedBlob: Blob | null = null;
    let capturedDownloadFilename: string | null = null;
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
      capturedBlob = blob as Blob;
      return 'blob:lastwar-backup-test';
    });
    URL.revokeObjectURL = vi.fn();
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        capturedDownloadFilename = this.download;
      });

    try {
      const { unmount } = render(<App env={env} />);

      await user.click(screen.getByRole('button', { name: /云同步|同步状态/ }));
      const dialog = screen.getByRole('dialog', { name: /云端同步与备份/ });
      await user.click(within(dialog).getByRole('button', { name: /导出 JSON 备份/ }));

      expect(capturedBlob).not.toBeNull();
      expect(capturedDownloadFilename).toBe('lastwar-todo-backup-2026-06-15.json');
      const exportedText = await readBlobText(capturedBlob!);
      expect(exportedText).toContain('Exported Daily Task');
      expect(exportedText).toContain('Exported Goal — Adam 5★');
      expect(exportedText).not.toContain(SECRET_PAT);
      expect(exportedText).not.toContain('secret-gist-export-test');

      // Test malformed JSON import -> clear error feedback, existing state untouched
      const fileInput = within(dialog).getByLabelText(/导入 JSON 备份/);
      const brokenFile = new File(['{ broken json'], 'broken.json', {
        type: 'application/json',
      });
      await user.upload(fileInput, brokenFile);

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(/JSON/);

      // Test invalid schema import -> clear error feedback
      const invalidSchemaFile = new File([JSON.stringify({ hello: 'world' })], 'bad-schema.json', {
        type: 'application/json',
      });
      await user.upload(fileInput, invalidSchemaFile);
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(/schemaVersion|格式无效/);

      unmount();

      // Import the valid exported JSON backup into a completely fresh environment
      const freshEnv = createTestEnvironment({ initialNow: t0.toISOString() });
      render(<App env={freshEnv} />);

      expect(screen.queryByText('Exported Daily Task')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /云同步|同步状态/ }));
      const freshDialog = screen.getByRole('dialog', { name: /云端同步与备份/ });
      const freshInput = within(freshDialog).getByLabelText(/导入 JSON 备份/);
      const validFile = new File([exportedText], 'lastwar-todo-backup.json', {
        type: 'application/json',
      });
      await user.upload(freshInput, validFile);

      expect(await within(freshDialog).findByText(/导入成功/)).toBeInTheDocument();
      await user.click(within(freshDialog).getByRole('button', { name: /关闭/ }));

      expect(screen.getByText('Exported Daily Task')).toBeInTheDocument();
      expect(freshEnv.storage.getItem(STORAGE_KEY)).toContain('Exported Goal — Adam 5★');
    } finally {
      clickSpy.mockRestore();
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });

  it('connects to an existing Gist ID from a fresh device via Settings entry, toggles PAT visibility, pulls cloud state, and surfaces auth errors safely', async () => {
    const user = userEvent.setup();
    const t0 = new Date('2026-06-15T05:00:00.000Z');
    const cloudState = addRecurringTask(
      createInitialState(t0),
      { title: 'Cloud Synced Task' },
      t0,
    );

    let rejectAuth = false;
    const fetchSpy = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (rejectAuth) {
        return new Response('Bad credentials', { status: 401 });
      }
      if ((init?.method ?? 'GET') === 'GET') {
        return new Response(
          JSON.stringify({
            id: 'existing-gist-777',
            updated_at: '2026-06-15T05:00:00Z',
            files: {
              [GIST_SYNC_FILENAME]: { content: serializeSyncedState(cloudState) },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Unexpected', { status: 500 });
    });

    const env = createTestEnvironment({
      initialNow: t0.toISOString(),
      fetchHandler: fetchSpy,
    });

    render(<App env={env} />);

    // Open Sync & Backup modal from Settings modal
    await user.click(screen.getByRole('button', { name: '打开设置' }));
    const settingsDialog = screen.getByRole('dialog', { name: '全局设置' });
    await user.click(within(settingsDialog).getByRole('button', { name: /打开同步与备份/ }));

    const syncDialog = screen.getByRole('dialog', { name: /云端同步与备份/ });
    const patInput = within(syncDialog).getByLabelText(/GitHub Personal Access Token/);
    expect(patInput).toHaveAttribute('type', 'password');

    // Toggle visibility
    await user.click(within(syncDialog).getByRole('button', { name: '显示 Token' }));
    expect(patInput).toHaveAttribute('type', 'text');
    await user.click(within(syncDialog).getByRole('button', { name: '隐藏 Token' }));
    expect(patInput).toHaveAttribute('type', 'password');

    await user.type(patInput, SECRET_PAT);
    await user.type(
      within(syncDialog).getByLabelText(/Secret Gist ID/),
      'existing-gist-777',
    );
    await user.click(within(syncDialog).getByRole('button', { name: /立即同步/ }));

    await waitFor(() => {
      expect(screen.getByText('Cloud Synced Task')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /云同步状态：已同步/ })).toBeInTheDocument();

    // Simulate expired/invalid token -> Error status without leaking PAT
    rejectAuth = true;
    await user.click(within(syncDialog).getByRole('button', { name: /立即同步/ }));
    const alert = await within(syncDialog).findByRole('alert');
    expect(alert).toHaveTextContent(/Token|权限|401/);
    expect(alert.textContent).not.toContain(SECRET_PAT);
    expect(screen.getByRole('button', { name: /云同步状态：同步出错/ })).toBeInTheDocument();
  });

  it('preserves mid-sync local edits without clobbering on pull and flushes queued auto-sync after in-flight push completes', async () => {
    const user = userEvent.setup();
    const t0 = new Date('2026-06-15T05:00:00.000Z');
    const t1 = new Date('2026-06-15T05:05:00.000Z');

    const base = addRecurringTask(createInitialState(t0), { title: 'Base Task' }, t0);
    const remoteNewer = addRecurringTask(base, { title: 'Remote Task' }, t1);

    let remoteContent = serializeSyncedState(remoteNewer);
    let remoteUpdatedAt = '2026-06-15T05:05:05Z';
    let patchCount = 0;

    let releaseFirstGet: (() => void) | null = null;
    let resolveFirstGetStarted!: () => void;
    const firstGetStartedPromise = new Promise<void>((resolve) => {
      resolveFirstGetStarted = resolve;
    });
    let holdFirstGet = true;

    let resolveHeldPatchStarted!: () => void;
    const heldPatchStartedPromise = new Promise<void>((resolve) => {
      resolveHeldPatchStarted = resolve;
    });
    let releaseHeldPatch: (() => void) | null = null;
    let holdNextPatch = false;

    const fetchSpy = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method === 'GET') {
        if (holdFirstGet) {
          holdFirstGet = false;
          resolveFirstGetStarted();
          await new Promise<void>((resolve) => {
            releaseFirstGet = resolve;
          });
        }
        return new Response(
          JSON.stringify({
            id: 'gist-inflight-1',
            updated_at: remoteUpdatedAt,
            files: { [GIST_SYNC_FILENAME]: { content: remoteContent } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (method === 'PATCH') {
        if (holdNextPatch) {
          holdNextPatch = false;
          resolveHeldPatchStarted();
          await new Promise<void>((resolve) => {
            releaseHeldPatch = resolve;
          });
        }
        patchCount += 1;
        const body = typeof init?.body === 'string' ? init.body : '';
        const parsed = JSON.parse(body) as { files: Record<string, { content: string }> };
        remoteContent = parsed.files[GIST_SYNC_FILENAME].content;
        remoteUpdatedAt = `2026-06-15T05:${String(10 + patchCount).padStart(2, '0')}:05Z`;
        return new Response(
          JSON.stringify({ id: 'gist-inflight-1', updated_at: remoteUpdatedAt }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response('Method Not Allowed', { status: 405 });
    });

    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:06:00.000Z',
      syncDebounceMs: 60,
      initialStorage: {
        [STORAGE_KEY]: JSON.stringify(base),
        [GIST_SYNC_STORAGE_KEY]: JSON.stringify({
          token: SECRET_PAT,
          gistId: 'gist-inflight-1',
          autoSyncEnabled: true,
          lastSyncedRemoteUpdatedAt: '2026-06-15T05:00:05Z',
          lastSyncedStateUpdatedAt: base.updatedAt,
        }),
      },
      fetchHandler: fetchSpy,
    });

    render(<App env={env} />);

    // --- Part 1: Mid-sync local edit while a PULL is in flight ---
    await user.click(screen.getByRole('button', { name: /云同步|同步状态/ }));
    const syncDialog = screen.getByRole('dialog', { name: /云端同步与备份/ });
    await user.click(within(syncDialog).getByRole('button', { name: /立即同步/ }));

    await firstGetStartedPromise;

    // Close modal while GET is still pending, then add a local task mid-sync
    await user.click(within(syncDialog).getByRole('button', { name: /关闭/ }));
    act(() => {
      env.clock.advanceBy(10_000);
    });
    await addQuickDailyTask(user, 'Mid-Sync Local Task');

    // Let debounce window fire while initial GET is still in flight
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    // Now release the in-flight GET -> resolves as 'pulled' with Remote Task
    act(() => {
      releaseFirstGet?.();
    });

    // Both Remote Task AND Mid-Sync Local Task MUST survive in UI and be pushed in follow-up PATCH!
    await waitFor(
      () => {
        expect(screen.getByText('Remote Task')).toBeInTheDocument();
        expect(screen.getByText('Mid-Sync Local Task')).toBeInTheDocument();
        expect(patchCount).toBeGreaterThanOrEqual(1);
        expect(remoteContent).toContain('Remote Task');
        expect(remoteContent).toContain('Mid-Sync Local Task');
      },
      { timeout: 3000 },
    );

    // --- Part 2: Mid-sync local edit while a PUSH (PATCH) is in flight ---
    const patchesBeforePart2 = patchCount;
    holdNextPatch = true;

    act(() => {
      env.clock.advanceBy(10_000);
    });
    await addQuickDailyTask(user, 'Push Edit One');

    await heldPatchStartedPromise;

    // While PATCH for 'Push Edit One' is in flight, add 'Push Edit Two' and let debounce fire
    act(() => {
      env.clock.advanceBy(10_000);
    });
    await addQuickDailyTask(user, 'Push Edit Two');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    // Release the first PATCH
    act(() => {
      releaseHeldPatch?.();
    });

    // Follow-up debounced sync MUST automatically push 'Push Edit Two' instead of dropping it!
    await waitFor(
      () => {
        expect(patchCount).toBeGreaterThanOrEqual(patchesBeforePart2 + 2);
        expect(remoteContent).toContain('Push Edit One');
        expect(remoteContent).toContain('Push Edit Two');
      },
      { timeout: 3000 },
    );
  });
});
