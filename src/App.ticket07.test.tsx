import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { SERVER_EXCHANGE_FILENAME } from './domain/serverIntelligence';
import { STORAGE_KEY } from './domain/store';
import {
  GIST_API_BASE,
  GIST_SYNC_FILENAME,
  GIST_SYNC_STORAGE_KEY,
} from './domain/sync';
import { createTestEnvironment } from './test/environment';
import { openTopModal, switchProfileFromHeader } from './test/uiHelpers';

describe('Ticket 07 — Offline Server Intelligence Modal, Watched Servers Radar & GitHub Gist Skill Exchange', () => {
  it('renders offline Home Server intelligence inside the top-bar modal with zero network requests on load', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.fn(async () => {
      throw new Error('Must not make network requests on normal page load');
    });

    const preseededState = {
      schemaVersion: 1,
      updatedAt: '2026-06-15T05:00:00.000Z',
      activeProfileId: 'profile-main',
      settings: {
        theme: 'dark',
        resetOffsetMinutes: 0,
        cycleAnchorWeekStart: '2026-01-05',
      },
      profiles: [
        {
          id: 'profile-main',
          name: '主号指挥官',
          homeServerId: 105,
          watchedServers: [],
          avatar: { kind: 'preset', presetId: 'commander' },
          preferences: { autoSinkCompleted: false, collapsedPanels: {} },
          tasks: [],
          dailyState: {
            gameDay: '2026-06-15',
            completedTaskIds: {},
            taskCounts: {},
          },
          updatedAt: '2026-06-15T05:00:00.000Z',
        },
      ],
      scopedServers: {
        '105': {
          serverId: 105,
          createdAt: '2025-10-01T02:00:00.000Z',
          seasonStarts: [
            { season: 1, startAt: '2026-02-01T02:00:00.000Z' },
            { season: 2, startAt: '2026-05-15T02:00:00.000Z' },
          ],
          syncedAt: '2026-06-14T10:00:00.000Z',
          source: 'cpt-hedge',
          updatedAt: '2026-06-14T10:00:00.000Z',
        },
      },
      lastServerSyncAt: '2026-06-14T10:00:00.000Z',
    };

    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:30:00.000Z',
      localTimeZone: 'Asia/Shanghai',
      initialStorage: {
        [STORAGE_KEY]: JSON.stringify(preseededState),
      },
      fetchHandler: fetchSpy,
    });

    render(<App env={env} />);

    // Hidden on main page until top-bar button clicked, zero network requests on load
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: '服务器周期情报' })).not.toBeInTheDocument();

    const modal = await openTopModal(user, '服务器情报');
    const panel = within(modal).getByRole('region', { name: '服务器周期情报' });
    const homeCard = within(panel).getByRole('region', { name: '本服情报' });

    // Server Day, Season, Home Shiny status
    expect(within(homeCard).getByText('#105')).toBeInTheDocument();
    expect(within(homeCard).getByText(/第 258 天/)).toBeInTheDocument();
    expect(within(homeCard).getByText(/第 2 赛季 \(S2\)/)).toBeInTheDocument();
    expect(within(homeCard).getByText(/明天/)).toBeInTheDocument();

    // Today's VS Alliance Duel Theme (Monday = 雷达训练)
    const vsSection = within(homeCard).getByLabelText('今日 VS 主题');
    expect(within(vsSection).getByText(/雷达训练/)).toBeInTheDocument();

    // Bi-Weekly alternating events
    const biWeeklySection = within(homeCard).getByLabelText('双周轮换活动');
    expect(within(biWeeklySection).getByText(/丧尸入侵/)).toBeInTheDocument();
    expect(within(biWeeklySection).getByText(/狂暴首领/)).toBeInTheDocument();
    expect(within(biWeeklySection).getByText(/将军试炼/)).toBeInTheDocument();
    expect(within(biWeeklySection).getByText(/末日降临/)).toBeInTheDocument();

    // Current & Next 4-hour Arms Race slots in both Server Time (UTC-2) and Local Time
    const armsRaceSection = within(homeCard).getByLabelText('军备竞赛时段');
    expect(within(armsRaceSection).getByText(/00:00–04:00/)).toBeInTheDocument();
    expect(within(armsRaceSection).getByText(/10:00–14:00/)).toBeInTheDocument();
    expect(within(armsRaceSection).getByText(/04:00–08:00/)).toBeInTheDocument();
    expect(within(armsRaceSection).getByText(/14:00–18:00/)).toBeInTheDocument();

    // Close modal via Escape key
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: '服务器周期情报' })).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('adds and removes flexible Watched Servers per Profile and highlights ONLY today\'s Shiny servers, updating on UTC-2 Game Day rollover', async () => {
    const user = userEvent.setup();

    const preseededState = {
      schemaVersion: 1,
      updatedAt: '2026-06-04T05:00:00.000Z',
      activeProfileId: 'p-main',
      settings: {
        theme: 'dark',
        resetOffsetMinutes: 0,
        cycleAnchorWeekStart: '2026-01-05',
      },
      profiles: [
        {
          id: 'p-main',
          name: '主号',
          homeServerId: 105,
          watchedServers: [],
          avatar: { kind: 'preset', presetId: 'commander' },
          preferences: { autoSinkCompleted: false, collapsedPanels: {} },
          tasks: [],
          dailyState: { gameDay: '2026-06-04', completedTaskIds: {}, taskCounts: {} },
          updatedAt: '2026-06-04T05:00:00.000Z',
        },
        {
          id: 'p-alt',
          name: '小号',
          homeServerId: 204,
          watchedServers: [],
          avatar: { kind: 'preset', presetId: 'tank' },
          preferences: { autoSinkCompleted: false, collapsedPanels: {} },
          tasks: [],
          dailyState: { gameDay: '2026-06-04', completedTaskIds: {}, taskCounts: {} },
          updatedAt: '2026-06-04T05:00:00.000Z',
        },
      ],
      scopedServers: {
        '105': {
          serverId: 105,
          createdAt: '2026-06-01T02:00:00.000Z',
          source: 'cpt-hedge',
          updatedAt: '2026-06-04T00:00:00.000Z',
        },
        '112': {
          serverId: 112,
          createdAt: '2026-06-02T02:00:00.000Z',
          source: 'cpt-hedge',
          updatedAt: '2026-06-04T00:00:00.000Z',
        },
        '113': {
          serverId: 113,
          createdAt: '2026-06-03T02:00:00.000Z',
          source: 'cpt-hedge',
          updatedAt: '2026-06-04T00:00:00.000Z',
        },
        '114': {
          serverId: 114,
          createdAt: '2026-06-01T02:00:00.000Z',
          source: 'cpt-hedge',
          updatedAt: '2026-06-04T00:00:00.000Z',
        },
        '204': {
          serverId: 204,
          createdAt: '2026-06-02T02:00:00.000Z',
          source: 'cpt-hedge',
          updatedAt: '2026-06-04T00:00:00.000Z',
        },
      },
    };

    const env = createTestEnvironment({
      initialNow: '2026-06-04T05:00:00.000Z',
      localTimeZone: 'Asia/Shanghai',
      initialStorage: { [STORAGE_KEY]: JSON.stringify(preseededState) },
    });

    render(<App env={env} />);

    const modal = await openTopModal(user, '服务器情报');
    const panel = within(modal).getByRole('region', { name: '服务器周期情报' });
    const watchedInput = within(panel).getByLabelText('添加关注服务器');
    await user.type(watchedInput, '105, 112-114, 204');
    await user.click(within(panel).getByRole('button', { name: /^添加$/ }));

    const chipList = within(panel).getByLabelText('已关注的服务器列表');
    expect(within(chipList).getByText('#105')).toBeInTheDocument();
    expect(within(chipList).getByText('#112–114')).toBeInTheDocument();
    expect(within(chipList).getByText('#204')).toBeInTheDocument();

    const radar = within(panel).getByRole('region', { name: '今日闪亮任务雷达' });
    expect(within(radar).getByText('#105')).toBeInTheDocument();
    expect(within(radar).getByText('#114')).toBeInTheDocument();
    expect(within(radar).queryByText('#112')).not.toBeInTheDocument();
    expect(within(radar).queryByText('#113')).not.toBeInTheDocument();
    expect(within(radar).queryByText('#204')).not.toBeInTheDocument();

    // Advance clock across UTC-2 Game Day rollover to 2026-06-05
    act(() => {
      env.clock.setNow('2026-06-05T02:00:00.000Z');
    });

    expect(within(radar).getByText('#112')).toBeInTheDocument();
    expect(within(radar).getByText('#204')).toBeInTheDocument();
    expect(within(radar).queryByText('#105')).not.toBeInTheDocument();
    expect(within(radar).queryByText('#114')).not.toBeInTheDocument();

    await user.click(within(chipList).getByRole('button', { name: '移除关注 #204' }));
    expect(within(chipList).queryByText('#204')).not.toBeInTheDocument();
    expect(within(radar).queryByText('#204')).not.toBeInTheDocument();

    await user.click(within(modal).getByRole('button', { name: '关闭服务器情报' }));
    await switchProfileFromHeader(user, '小号');

    const altModal = await openTopModal(user, '服务器情报');
    const altChipList = within(altModal).getByLabelText('已关注的服务器列表');
    expect(within(altChipList).queryByText('#105')).not.toBeInTheDocument();
    expect(within(altChipList).queryByText('#112–114')).not.toBeInTheDocument();
  });

  it('publishes scoped server lookup list to Secret GitHub Gist and pulls skill-fulfilled results, retaining ONLY scoped servers across all Profiles', async () => {
    const user = userEvent.setup();

    const preseededState = {
      schemaVersion: 1,
      updatedAt: '2026-06-04T05:00:00.000Z',
      activeProfileId: 'p-main',
      settings: {
        theme: 'dark',
        resetOffsetMinutes: 0,
        cycleAnchorWeekStart: '2026-01-05',
      },
      profiles: [
        {
          id: 'p-main',
          name: '主号',
          homeServerId: 105,
          watchedServers: [{ kind: 'range', startServerId: 112, endServerId: 113 }],
          avatar: { kind: 'preset', presetId: 'commander' },
          preferences: { autoSinkCompleted: false, collapsedPanels: {} },
          tasks: [],
          dailyState: { gameDay: '2026-06-04', completedTaskIds: {}, taskCounts: {} },
          updatedAt: '2026-06-04T05:00:00.000Z',
        },
        {
          id: 'p-alt',
          name: '小号',
          homeServerId: 204,
          watchedServers: [{ kind: 'single', serverId: 300 }],
          avatar: { kind: 'preset', presetId: 'tank' },
          preferences: { autoSinkCompleted: false, collapsedPanels: {} },
          tasks: [],
          dailyState: { gameDay: '2026-06-04', completedTaskIds: {}, taskCounts: {} },
          updatedAt: '2026-06-04T05:00:00.000Z',
        },
      ],
      scopedServers: {},
    };

    const gistFiles: Record<string, { content: string }> = {
      [GIST_SYNC_FILENAME]: { content: JSON.stringify(preseededState) },
    };

    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      expect(url).toBe(`${GIST_API_BASE}/gist-srv-1`);
      const method = init?.method ?? 'GET';
      if (method === 'GET') {
        return new Response(
          JSON.stringify({
            id: 'gist-srv-1',
            updated_at: '2026-06-04T05:00:00Z',
            files: gistFiles,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (method === 'PATCH') {
        const parsed = JSON.parse(String(init?.body)) as {
          files: Record<string, { content: string }>;
        };
        Object.assign(gistFiles, parsed.files);
        return new Response(
          JSON.stringify({
            id: 'gist-srv-1',
            updated_at: '2026-06-04T05:01:00Z',
            files: gistFiles,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Method Not Allowed', { status: 405 });
    });

    const env = createTestEnvironment({
      initialNow: '2026-06-04T05:00:00.000Z',
      localTimeZone: 'Asia/Shanghai',
      initialStorage: {
        [STORAGE_KEY]: JSON.stringify(preseededState),
        [GIST_SYNC_STORAGE_KEY]: JSON.stringify({
          token: 'ghp_server_exchange_token',
          gistId: 'gist-srv-1',
          autoSyncEnabled: false,
        }),
      },
      fetchHandler: fetchSpy,
    });

    render(<App env={env} />);
    expect(fetchSpy).not.toHaveBeenCalled();

    const modal = await openTopModal(user, '服务器情报');
    const panel = within(modal).getByRole('region', { name: '服务器周期情报' });

    // Step 1: Publish requested servers to Secret Gist
    await user.click(
      within(panel).getByRole('button', { name: /写入待查清单到 GitHub/ }),
    );
    const publishBanner = await within(panel).findByRole('status');
    expect(publishBanner).toHaveTextContent(/已将 5 个待查服务器写入 GitHub Gist/);

    const uploadedDoc = JSON.parse(gistFiles[SERVER_EXCHANGE_FILENAME].content) as {
      requestedServerIds: number[];
    };
    expect(uploadedDoc.requestedServerIds).toEqual([105, 112, 113, 204, 300]);

    // Simulate local skill fulfilling the exchange file (plus an unrelated server 999 that must be filtered out)
    gistFiles[SERVER_EXCHANGE_FILENAME] = {
      content: JSON.stringify({
        schemaVersion: 1,
        requestedServerIds: [105, 112, 113, 204, 300],
        requestedAt: '2026-06-04T05:00:00.000Z',
        fulfilledAt: '2026-06-04T05:02:00.000Z',
        source: 'cpt-hedge',
        servers: {
          '105': { serverId: 105, createdAt: '2026-06-01T02:00:00.000Z', source: 'cpt-hedge' },
          '112': { serverId: 112, createdAt: '2026-06-01T02:00:00.000Z', source: 'cpt-hedge' },
          '113': { serverId: 113, createdAt: '2026-06-02T02:00:00.000Z', source: 'cpt-hedge' },
          '204': { serverId: 204, createdAt: '2026-06-02T02:00:00.000Z', source: 'cpt-hedge' },
          '300': { serverId: 300, createdAt: '2026-06-02T02:00:00.000Z', source: 'cpt-hedge' },
          '999': { serverId: 999, createdAt: '2026-06-01T02:00:00.000Z', source: 'cpt-hedge' },
        },
      }),
    };

    // Step 2: Pull fulfilled results from Secret Gist
    await user.click(
      within(panel).getByRole('button', { name: /从 GitHub 读取同步结果/ }),
    );
    await within(panel).findByText(/定向同步 5 个目标服务器/);

    // Home Server card immediately displays 第 4 天 & 今日闪亮
    const homeCard = within(panel).getByRole('region', { name: '本服情报' });
    expect(within(homeCard).getByText('第 4 天')).toBeInTheDocument();
    expect(within(homeCard).getByText(/今日闪亮/)).toBeInTheDocument();

    // Radar highlights ONLY #112 (today) and excludes #113 (tomorrow)
    const radar = within(panel).getByRole('region', { name: '今日闪亮任务雷达' });
    expect(within(radar).getByText('#112')).toBeInTheDocument();
    expect(within(radar).queryByText('#113')).not.toBeInTheDocument();

    // Verify persisted storage retains strictly [105, 112, 113, 204, 300] (no 999)
    const persisted = JSON.parse(env.storage.getItem(STORAGE_KEY)!) as {
      scopedServers: Record<string, unknown>;
      lastServerSyncAt?: string;
    };
    expect(Object.keys(persisted.scopedServers).sort()).toEqual([
      '105',
      '112',
      '113',
      '204',
      '300',
    ]);
    expect(persisted.lastServerSyncAt).toBe('2026-06-04T05:00:00.000Z');
  });

  it('supports offline local JSON import, manual calibration precedence over subsequent syncs, and graceful alerts when Gist is missing or network fails', async () => {
    const user = userEvent.setup();

    const preseededState = {
      schemaVersion: 1,
      updatedAt: '2026-06-04T05:00:00.000Z',
      activeProfileId: 'p-main',
      settings: {
        theme: 'dark',
        resetOffsetMinutes: 0,
        cycleAnchorWeekStart: '2026-01-05',
      },
      profiles: [
        {
          id: 'p-main',
          name: '主号',
          homeServerId: 105,
          watchedServers: [{ kind: 'single', serverId: 112 }],
          avatar: { kind: 'preset', presetId: 'commander' },
          preferences: { autoSinkCompleted: false, collapsedPanels: {} },
          tasks: [],
          dailyState: { gameDay: '2026-06-04', completedTaskIds: {}, taskCounts: {} },
          updatedAt: '2026-06-04T05:00:00.000Z',
        },
      ],
      scopedServers: {},
    };

    const env = createTestEnvironment({
      initialNow: '2026-06-04T05:00:00.000Z',
      localTimeZone: 'Asia/Shanghai',
      initialStorage: { [STORAGE_KEY]: JSON.stringify(preseededState) },
      fetchHandler: async () => {
        throw new TypeError('Failed to fetch');
      },
    });

    render(<App env={env} />);

    const modal = await openTopModal(user, '服务器情报');
    const panel = within(modal).getByRole('region', { name: '服务器周期情报' });

    // Without Gist configured, clicking publish gives clear actionable guidance
    await user.click(
      within(panel).getByRole('button', { name: /写入待查清单到 GitHub/ }),
    );
    expect(await within(panel).findByRole('alert')).toHaveTextContent(/配置 GitHub PAT/);

    // Manual calibration works completely offline
    await user.click(within(panel).getByRole('button', { name: '手动校准' }));
    const calibrationSection = within(panel).getByRole('region', {
      name: '服务器手动校准',
    });

    const serverIdInput = within(calibrationSection).getByLabelText('校准服务器编号');
    await user.clear(serverIdInput);
    await user.type(serverIdInput, '105');
    await user.click(
      within(calibrationSection).getByRole('radio', { name: /今日/ }),
    );
    await user.click(
      within(calibrationSection).getByRole('button', { name: '保存手动校准' }),
    );

    const homeCard = within(panel).getByRole('region', { name: '本服情报' });
    expect(within(homeCard).getByText(/今日闪亮/)).toBeInTheDocument();
    expect(within(homeCard).getByText(/手动校准生效/)).toBeInTheDocument();

    // Import a local JSON exchange file with conflicting dates (105 -> Tomorrow, 112 -> Today)
    const fileInput = within(panel).getByLabelText('导入本地服务器同步 JSON 文件');
    const localExchangeJson = JSON.stringify({
      schemaVersion: 1,
      requestedServerIds: [105, 112],
      fulfilledAt: '2026-06-04T05:00:00.000Z',
      servers: {
        '105': { serverId: 105, createdAt: '2026-06-02T02:00:00.000Z' },
        '112': { serverId: 112, createdAt: '2026-06-01T02:00:00.000Z' },
      },
    });
    await user.upload(
      fileInput,
      new File([localExchangeJson], SERVER_EXCHANGE_FILENAME, {
        type: 'application/json',
      }),
    );

    await within(panel).findByText(/本地 JSON 定向同步 2 个目标服务器/);

    // Manual calibration on 105 MUST still take precedence (Today), while 112 updates to Today!
    expect(within(homeCard).getByText(/今日闪亮/)).toBeInTheDocument();
    expect(within(homeCard).getByText(/手动校准生效/)).toBeInTheDocument();
    const radar = within(panel).getByRole('region', { name: '今日闪亮任务雷达' });
    expect(within(radar).getByText('#112')).toBeInTheDocument();

    // Clearing manual calibration on 105 restores the imported schedule (Tomorrow)
    await user.clear(serverIdInput);
    await user.type(serverIdInput, '105');
    await user.click(
      within(calibrationSection).getByRole('button', { name: '清除手动校准' }),
    );
    expect(within(homeCard).getByText(/明天/)).toBeInTheDocument();
    expect(within(homeCard).queryByText(/手动校准生效/)).not.toBeInTheDocument();
  });

  it('allows manually flipping bi-weekly events (Zombie Invasion <-> General\'s Trial) and persists across reload and exchange pull', async () => {
    const user = userEvent.setup();
    const preseededState = {
      schemaVersion: 1,
      updatedAt: '2026-06-15T05:00:00.000Z',
      activeProfileId: 'profile-main',
      settings: {
        theme: 'dark',
        resetOffsetMinutes: 0,
        cycleAnchorWeekStart: '2026-01-05',
      },
      profiles: [
        {
          id: 'profile-main',
          name: '主号指挥官',
          homeServerId: 105,
          watchedServers: [],
          avatar: { kind: 'preset', presetId: 'commander' },
          preferences: { autoSinkCompleted: false, collapsedPanels: {} },
          tasks: [],
          dailyState: {
            gameDay: '2026-06-15',
            completedTaskIds: {},
            taskCounts: {},
          },
          updatedAt: '2026-06-15T05:00:00.000Z',
        },
      ],
      scopedServers: {
        '105': {
          serverId: 105,
          createdAt: '2026-06-15T02:00:00.000Z',
          syncedAt: '2026-06-15T04:00:00.000Z',
          source: 'cpt-hedge',
          updatedAt: '2026-06-15T04:00:00.000Z',
        },
      },
    };

    const env = createTestEnvironment({
      initialNow: '2026-06-15T05:30:00.000Z',
      localTimeZone: 'Asia/Shanghai',
      initialStorage: {
        [STORAGE_KEY]: JSON.stringify(preseededState),
      },
    });

    const { unmount } = render(<App env={env} />);
    const modal = await openTopModal(user, '服务器情报');
    const homeCard = within(modal).getByRole('region', { name: '本服情报' });
    const biWeeklySection = within(homeCard).getByLabelText('双周轮换活动');

    // Initial state: This Week = Zombie Invasion + Rampage Bosses; Next Week = General's Trial + Doomsday
    expect(biWeeklySection).toHaveTextContent(/本周双周活动.*丧尸入侵.*狂暴首领.*下周预告.*将军试炼.*末日降临/);
    expect(within(biWeeklySection).queryByText('已手动翻转')).not.toBeInTheDocument();

    // Click flip button
    await user.click(
      within(biWeeklySection).getByRole('button', { name: '翻转本周/下周' }),
    );
    expect(biWeeklySection).toHaveTextContent(/本周双周活动.*将军试炼.*末日降临.*下周预告.*丧尸入侵.*狂暴首领/);
    expect(within(biWeeklySection).getByText('已手动翻转')).toBeInTheDocument();

    // Subsequent exchange JSON sync updating createdAt to an odd week MUST NOT undo the manual flip
    const fileInput = within(modal).getByLabelText('导入本地服务器同步 JSON 文件');
    await user.upload(
      fileInput,
      new File(
        [
          JSON.stringify({
            schemaVersion: 1,
            requestedServerIds: [105],
            fulfilledAt: '2026-06-15T06:00:00.000Z',
            servers: {
              '105': { serverId: 105, createdAt: '2026-06-08T02:00:00.000Z' },
            },
          }),
        ],
        SERVER_EXCHANGE_FILENAME,
        { type: 'application/json' },
      ),
    );
    await within(modal).findByText(/本地 JSON 定向同步 1 个目标服务器/);
    expect(biWeeklySection).toHaveTextContent(/本周双周活动.*将军试炼.*末日降临.*下周预告.*丧尸入侵.*狂暴首领/);

    // Remount from storage preserves flipped bi-weekly events
    unmount();
    render(<App env={env} />);
    const reopenedModal = await openTopModal(user, '服务器情报');
    const reopenedBiWeekly = within(reopenedModal).getByLabelText('双周轮换活动');
    expect(reopenedBiWeekly).toHaveTextContent(/本周双周活动.*将军试炼.*末日降临.*下周预告.*丧尸入侵.*狂暴首领/);

    // Clicking flip again swaps back
    await user.click(
      within(reopenedBiWeekly).getByRole('button', { name: '翻转本周/下周' }),
    );
    expect(reopenedBiWeekly).toHaveTextContent(/本周双周活动.*丧尸入侵.*狂暴首领.*下周预告.*将军试炼.*末日降临/);
  });

  it('supports flipping bi-weekly events even when no homeServerId is configured', async () => {
    const user = userEvent.setup();
    const env = createTestEnvironment({
      initialNow: '2026-06-08T05:30:00.000Z', // Monday, 22 weeks from 2026-01-05 -> even week -> zombie
      localTimeZone: 'Asia/Shanghai',
    });

    render(<App env={env} />);
    const modal = await openTopModal(user, '服务器情报');
    const biWeeklySection = within(modal).getByLabelText('双周轮换活动');

    expect(biWeeklySection).toHaveTextContent(/本周双周活动.*丧尸入侵.*狂暴首领.*下周预告.*将军试炼.*末日降临/);
    await user.click(
      within(biWeeklySection).getByRole('button', { name: '翻转本周/下周' }),
    );
    expect(biWeeklySection).toHaveTextContent(/本周双周活动.*将军试炼.*末日降临.*下周预告.*丧尸入侵.*狂暴首领/);
    expect(within(biWeeklySection).getByText('已手动翻转')).toBeInTheDocument();
  });
});
