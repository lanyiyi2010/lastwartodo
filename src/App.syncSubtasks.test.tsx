import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import {
  STORAGE_KEY,
  addLimitedTimeTask,
  addRecurringTask,
  adjustSubtaskCounter,
  createInitialState,
  getActiveProfile,
  toggleSubtaskCompletion,
} from './domain/store';
import type { LimitedTimeTask, RecurringTask } from './domain/types';
import {
  GIST_SYNC_FILENAME,
  GIST_SYNC_STORAGE_KEY,
  serializeSyncedState,
} from './domain/sync';
import { createTestEnvironment } from './test/environment';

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

describe('Subtasks — Multi-Device Gist Safe Merge & Backup UI Integration', () => {
  const SECRET_PAT = 'ghp_subtaskSyncTestToken_XYZ987';

  it('resolves diverged Gist conflict via Safe Merge preserving concurrent recurring and limited-time subtask progress in UI and storage', async () => {
    const user = userEvent.setup();
    const t0 = new Date('2026-06-15T05:00:00.000Z');
    const t1 = new Date('2026-06-15T05:10:00.000Z');
    const t2 = new Date('2026-06-15T05:20:00.000Z');
    const tNow = new Date('2026-06-15T05:30:00.000Z');

    let base = createInitialState(t0);
    base = addRecurringTask(
      base,
      {
        title: '秘密任务',
        category: 'daily',
        subtasks: [
          { title: '发送秘密任务', completionMode: { type: 'counter', targetCount: 5 } },
          { title: '协助秘密任务', completionMode: { type: 'checkbox' } },
        ],
      },
      t0,
    );
    base = addLimitedTimeTask(
      base,
      {
        title: '限时战役',
        category: 'event',
        deadlineAt: '2026-06-20T02:00:00.000Z',
        subtasks: [
          { title: '占领据点', completionMode: { type: 'checkbox' } },
          { title: '击杀首领', completionMode: { type: 'counter', targetCount: 3 } },
        ],
      },
      t0,
    );

    const recTask = getActiveProfile(base).tasks[0] as RecurringTask;
    const limTask = getActiveProfile(base).tasks[1] as LimitedTimeTask;
    const [recSend, recAssist] = recTask.subtasks!;
    const [limOccupy, limBoss] = limTask.subtasks!;

    // Phone (local) completes recSend (5/5) and checks limOccupy
    let localState = adjustSubtaskCounter(base, recTask.id, recSend.id, 5, t1);
    localState = toggleSubtaskCompletion(localState, limTask.id, limOccupy.id, t1);

    // Desktop (remote) checks recAssist and completes limBoss (3/3)
    let remoteState = toggleSubtaskCompletion(base, recTask.id, recAssist.id, t2);
    remoteState = adjustSubtaskCounter(remoteState, limTask.id, limBoss.id, 3, t2);

    let gistContent = serializeSyncedState(remoteState);
    let gistUpdatedAt = '2026-06-15T05:20:05Z';
    let patchCount = 0;

    const env = createTestEnvironment({
      initialNow: tNow.toISOString(),
      initialStorage: {
        [STORAGE_KEY]: JSON.stringify(localState),
        [GIST_SYNC_STORAGE_KEY]: JSON.stringify({
          token: SECRET_PAT,
          gistId: 'gist-subtasks-merge',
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
              id: 'gist-subtasks-merge',
              updated_at: gistUpdatedAt,
              files: { [GIST_SYNC_FILENAME]: { content: gistContent } },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        if (method === 'PATCH') {
          patchCount += 1;
          const body = typeof init?.body === 'string' ? init.body : '';
          const parsed = JSON.parse(body) as { files: Record<string, { content: string }> };
          gistContent = parsed.files[GIST_SYNC_FILENAME].content;
          gistUpdatedAt = '2026-06-15T05:30:05Z';
          return new Response(
            JSON.stringify({ id: 'gist-subtasks-merge', updated_at: gistUpdatedAt }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response('Method Not Allowed', { status: 405 });
      }),
    });

    const { unmount } = render(<App env={env} />);

    // Before sync: 2/4 subtasks complete (1 from recurring, 1 from limited)
    const progressSection = screen.getByLabelText('今日进度总览');
    expect(within(progressSection).getByText('2 / 4')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /云同步|同步状态/ }));
    await user.click(
      within(screen.getByRole('dialog', { name: /云端同步与备份/ })).getByRole('button', {
        name: /立即同步/,
      }),
    );

    const conflictDialog = await screen.findByRole('dialog', { name: /同步冲突/ });
    await user.click(within(conflictDialog).getByRole('button', { name: /安全合并/ }));

    await waitFor(() => {
      expect(patchCount).toBe(1);
      expect(screen.queryByRole('dialog', { name: /同步冲突/ })).not.toBeInTheDocument();
    });

    // After Safe Merge: all 4 subtasks are complete -> both parent cards sit in Completed with 2/2 and progress is 4/4 (100%)
    expect(within(progressSection).getByText('4 / 4')).toBeInTheDocument();
    expect(within(progressSection).getByText('100%')).toBeInTheDocument();

    const completedSection = screen.getByLabelText('已完成任务');
    const recCard = within(completedSection).getByText('秘密任务').closest('li')!;
    const limCard = within(completedSection).getByText('限时战役').closest('li')!;
    expect(within(recCard).getByText('2/2')).toBeInTheDocument();
    expect(within(limCard).getByText('2/2')).toBeInTheDocument();

    // Reload from persisted storage -> merged state persists
    unmount();
    render(<App env={env} />);
    expect(within(screen.getByLabelText('今日进度总览')).getByText('4 / 4')).toBeInTheDocument();
    expect(within(screen.getByLabelText('已完成任务')).getByText('秘密任务')).toBeInTheDocument();
    expect(within(screen.getByLabelText('已完成任务')).getByText('限时战役')).toBeInTheDocument();
  });

  it('exports and imports JSON backups preserving recurring and limited subtasks progress and imports legacy schemaVersion 1 backups cleanly', async () => {
    const user = userEvent.setup();
    const t0 = new Date('2026-06-15T05:00:00.000Z');
    const t1 = new Date('2026-06-15T05:10:00.000Z');

    let state = createInitialState(t0);
    state = addRecurringTask(
      state,
      {
        title: '备份周期包',
        subtasks: [
          { title: '子项A', completionMode: { type: 'checkbox' } },
          { title: '子项B', completionMode: { type: 'counter', targetCount: 3 } },
        ],
      },
      t0,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: '备份限时包',
        deadlineAt: '2026-06-20T02:00:00.000Z',
        subtasks: [
          { title: '阶段甲', completionMode: { type: 'checkbox' } },
          { title: '阶段乙', completionMode: { type: 'counter', targetCount: 4 } },
        ],
      },
      t0,
    );

    const recTask = getActiveProfile(state).tasks[0] as RecurringTask;
    const limTask = getActiveProfile(state).tasks[1] as LimitedTimeTask;
    state = toggleSubtaskCompletion(state, recTask.id, recTask.subtasks![0].id, t1);
    state = adjustSubtaskCounter(state, recTask.id, recTask.subtasks![1].id, 2, t1);
    state = toggleSubtaskCompletion(state, limTask.id, limTask.subtasks![0].id, t1);
    state = adjustSubtaskCounter(state, limTask.id, limTask.subtasks![1].id, 3, t1);

    const sourceEnv = createTestEnvironment({
      initialNow: t1.toISOString(),
      initialStorage: {
        [STORAGE_KEY]: JSON.stringify(state),
        [GIST_SYNC_STORAGE_KEY]: JSON.stringify({
          token: SECRET_PAT,
          gistId: 'gist-backup-subtasks',
          autoSyncEnabled: false,
        }),
      },
    });

    let capturedBlob: Blob | null = null;
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
      capturedBlob = blob as Blob;
      return 'blob:subtask-backup';
    });
    URL.revokeObjectURL = vi.fn();
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    try {
      const { unmount } = render(<App env={sourceEnv} />);
      await user.click(screen.getByRole('button', { name: /云同步|同步状态/ }));
      const syncDialog = screen.getByRole('dialog', { name: /云端同步与备份/ });
      await user.click(within(syncDialog).getByRole('button', { name: /导出 JSON 备份/ }));

      expect(capturedBlob).not.toBeNull();
      const exportedText = await readBlobText(capturedBlob!);
      expect(exportedText).toContain('备份周期包');
      expect(exportedText).toContain('备份限时包');
      expect(exportedText).not.toContain(SECRET_PAT);

      unmount();

      // Import exported backup into fresh environment
      const freshEnv = createTestEnvironment({ initialNow: t1.toISOString() });
      const { unmount: unmountFresh } = render(<App env={freshEnv} />);

      await user.click(screen.getByRole('button', { name: /云同步|同步状态/ }));
      const freshDialog = screen.getByRole('dialog', { name: /云端同步与备份/ });
      const fileInput = within(freshDialog).getByLabelText(/导入 JSON 备份/);
      await user.upload(
        fileInput,
        new File([exportedText], 'backup.json', { type: 'application/json' }),
      );
      expect(await within(freshDialog).findByText(/导入成功/)).toBeInTheDocument();
      await user.click(within(freshDialog).getByRole('button', { name: /关闭/ }));

      expect(within(screen.getByLabelText('今日进度总览')).getByText('2 / 4')).toBeInTheDocument();
      expect(screen.getByText('2 / 3')).toBeInTheDocument();
      expect(screen.getByText('3 / 4')).toBeInTheDocument();

      // Now import a legacy schemaVersion: 1 JSON backup without any subtasks field
      const legacyJson = JSON.stringify({
        schemaVersion: 1,
        updatedAt: '2026-06-15T05:00:00.000Z',
        activeProfileId: 'profile-default',
        settings: {
          theme: 'dark',
          resetOffsetMinutes: 0,
          cycleAnchorWeekStart: '2026-06-15',
        },
        profiles: [
          {
            id: 'profile-default',
            name: '主号指挥官',
            watchedServers: [],
            avatar: { kind: 'preset', presetId: 'commander' },
            preferences: { autoSinkCompleted: true, collapsedPanels: {} },
            tasks: [
              {
                id: 'task-legacy-1',
                kind: 'recurring',
                title: '旧版无子任务日常',
                category: 'daily',
                icon: { kind: 'tactical', badgeId: 'radar' },
                completionMode: { type: 'checkbox' },
                recurrence: { type: 'daily' },
                paused: false,
                order: 0,
                createdAt: '2026-06-15T05:00:00.000Z',
                updatedAt: '2026-06-15T05:00:00.000Z',
              },
            ],
            goals: [],
            dailyState: {
              gameDay: '2026-06-15',
              completedTaskIds: { 'task-legacy-1': true },
              taskCounts: {},
            },
            history: [],
            updatedAt: '2026-06-15T05:00:00.000Z',
          },
        ],
        taskPool: [],
        customTemplates: [],
        scopedServers: {},
      });

      await user.click(screen.getByRole('button', { name: /云同步|同步状态/ }));
      const dialog2 = screen.getByRole('dialog', { name: /云端同步与备份/ });
      await user.upload(
        within(dialog2).getByLabelText(/导入 JSON 备份/),
        new File([legacyJson], 'legacy-v1.json', { type: 'application/json' }),
      );
      expect(await within(dialog2).findByText(/导入成功/)).toBeInTheDocument();
      await user.click(within(dialog2).getByRole('button', { name: /关闭/ }));

      expect(screen.getByText('旧版无子任务日常')).toBeInTheDocument();
      expect(within(screen.getByLabelText('今日进度总览')).getByText('1 / 1')).toBeInTheDocument();
      unmountFresh();
    } finally {
      clickSpy.mockRestore();
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });
});
