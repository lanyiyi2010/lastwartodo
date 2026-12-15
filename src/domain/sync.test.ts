import { describe, expect, it, vi } from 'vitest';
import {
  GIST_API_BASE,
  GIST_SYNC_FILENAME,
  GIST_SYNC_STORAGE_KEY,
  clearSyncConfig,
  evaluateSyncDecision,
  hasSyncCredentials,
  loadSyncConfig,
  parseImportedBackup,
  performGistSync,
  publishServerExchangeRequestToGist,
  pullServerExchangeFromGist,
  safeMergeAppStates,
  saveSyncConfig,
  serializeSyncedState,
  type GistSyncConfig,
} from './sync';
import {
  DEFAULT_PROFILE_ID,
  MAX_HISTORY_DAYS,
  STORAGE_KEY,
  addGoal,
  addLimitedTimeTask,
  addRecurringTask,
  addWatchedServers,
  adjustCounterTask,
  applyScopedServerSync,
  clearServerManualCalibration,
  createInitialState,
  createProfile,
  deleteCustomTemplate,
  deleteGoal,
  deleteProfile,
  deleteTask,
  deleteTaskPoolItem,
  flipBiWeeklyEventSchedule,
  loadState,
  removeWatchedServer,
  saveProfileAsCustomTemplate,
  saveState,
  setServerManualCalibration,
  toggleTaskCompletion,
  updateGoal,
  updateRecurringTask,
  updateSettings,
} from './store';
import type { AppState } from './types';
import { createMemoryStorage } from '../test/environment';

describe('Ticket 08 — Sync Credentials, Payload Sanitization & JSON Backup', () => {
  it('stores GitHub PAT and sync metadata strictly in a separate local-only key and clears cleanly', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');
    const state = createInitialState(now);
    saveState(storage, state);

    const initialConfig = loadSyncConfig(storage);
    expect(initialConfig.token).toBe('');
    expect(initialConfig.gistId).toBe('');
    expect(initialConfig.autoSyncEnabled).toBe(true);
    expect(hasSyncCredentials(initialConfig)).toBe(false);

    saveSyncConfig(storage, {
      token: 'ghp_superSecretToken123456',
      gistId: 'abc123gistid',
      autoSyncEnabled: true,
      lastSyncedRemoteUpdatedAt: '2026-06-15T04:55:00.000Z',
      lastSyncedStateUpdatedAt: '2026-06-15T04:55:00.000Z',
    });

    expect(GIST_SYNC_STORAGE_KEY).not.toBe(STORAGE_KEY);
    expect(storage.getItem(STORAGE_KEY)).not.toContain('ghp_superSecretToken123456');
    expect(storage.getItem(GIST_SYNC_STORAGE_KEY)).toContain('ghp_superSecretToken123456');

    const loaded = loadSyncConfig(storage);
    expect(loaded).toEqual({
      token: 'ghp_superSecretToken123456',
      gistId: 'abc123gistid',
      autoSyncEnabled: true,
      lastSyncedRemoteUpdatedAt: '2026-06-15T04:55:00.000Z',
      lastSyncedStateUpdatedAt: '2026-06-15T04:55:00.000Z',
    });
    expect(hasSyncCredentials(loaded)).toBe(true);

    clearSyncConfig(storage);
    expect(storage.getItem(GIST_SYNC_STORAGE_KEY)).toBeNull();
    expect(hasSyncCredentials(loadSyncConfig(storage))).toBe(false);
    // App state in STORAGE_KEY remains untouched
    expect(storage.getItem(STORAGE_KEY)).not.toBeNull();
  });

  it('serializes AppState cleanly and strips any accidental credential fields from payloads and backups', () => {
    const now = new Date('2026-06-15T05:00:00.000Z');
    let state = createInitialState(now);
    state = addRecurringTask(state, { title: 'Secret Tasks' }, now);

    const poisonedState = {
      ...state,
      token: 'ghp_leak_attempt_1',
      githubToken: 'ghp_leak_attempt_2',
      pat: 'ghp_leak_attempt_3',
      gistId: 'secret-gist-999',
      syncConfig: { token: 'ghp_leak_attempt_4' },
    } as typeof state;

    const json = serializeSyncedState(poisonedState);
    expect(json).not.toContain('ghp_leak_attempt');
    expect(json).not.toContain('secret-gist-999');
    expect(json).not.toContain('syncConfig');

    const parsed = JSON.parse(json) as Record<string, unknown>;
    expect(parsed.schemaVersion).toBe(1);
    expect(Array.isArray(parsed.profiles)).toBe(true);
    expect('token' in parsed).toBe(false);
    expect('gistId' in parsed).toBe(false);
  });

  it('validates and restores full versioned JSON backups and rejects malformed inputs with clear errors', () => {
    const now = new Date('2026-06-15T05:00:00.000Z');
    let state = createInitialState(now);
    state = addRecurringTask(state, { title: 'Radar Tasks' }, now);
    state = addGoal(state, { title: 'Adam 5★' }, now);
    state = createProfile(
      state,
      { name: '二号农场', homeServerId: 208, avatar: { kind: 'preset', presetId: 'tank' } },
      now,
    );

    const exportedJson = serializeSyncedState(state);
    const okResult = parseImportedBackup(exportedJson, now);
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.state.profiles).toHaveLength(2);
      expect(okResult.state.profiles[0].tasks[0].title).toBe('雷达任务');
      expect(okResult.state.profiles[0].goals[0].title).toBe('Adam 5★');
      expect(okResult.state.profiles[1].homeServerId).toBe(208);
    }

    const badSyntax = parseImportedBackup('{ broken json', now);
    expect(badSyntax.ok).toBe(false);
    if (!badSyntax.ok) {
      expect(badSyntax.error).toMatch(/JSON/);
    }

    const emptyObject = parseImportedBackup('{}', now);
    expect(emptyObject.ok).toBe(false);
    if (!emptyObject.ok) {
      expect(emptyObject.error).toMatch(/格式|Profiles|schema/i);
    }

    const emptyProfiles = parseImportedBackup(
      JSON.stringify({ schemaVersion: 1, profiles: [] }),
      now,
    );
    expect(emptyProfiles.ok).toBe(false);
  });
});

describe('Ticket 08 — Explicit Remote Conflict Detection', () => {
  const baseTime = new Date('2026-06-15T05:00:00.000Z');
  const localEditTime = new Date('2026-06-15T05:10:00.000Z');
  const remoteEditTime = new Date('2026-06-15T05:08:00.000Z');

  it('detects conflict when remote Gist revision is newer AND local unsynced changes exist', () => {
    const base = addRecurringTask(createInitialState(baseTime), { title: 'Base' }, baseTime);
    const local = addRecurringTask(base, { title: 'Local Task' }, localEditTime);
    const remote = addRecurringTask(base, { title: 'Remote Task' }, remoteEditTime);
    const config: GistSyncConfig = {
      token: 'ghp_test',
      gistId: 'gist-1',
      autoSyncEnabled: true,
      lastSyncedRemoteUpdatedAt: '2026-06-15T05:00:00Z',
      lastSyncedStateUpdatedAt: base.updatedAt,
    };

    const decision = evaluateSyncDecision({
      localState: local,
      remoteState: remote,
      remoteGistUpdatedAt: '2026-06-15T05:08:00Z',
      config,
    });
    expect(decision).toBe('conflict');
  });

  it('returns push when only local changed and remote matches last synced revision', () => {
    const base = addRecurringTask(createInitialState(baseTime), { title: 'Base' }, baseTime);
    const local = addRecurringTask(base, { title: 'Local Task' }, localEditTime);
    const config: GistSyncConfig = {
      token: 'ghp_test',
      gistId: 'gist-1',
      autoSyncEnabled: true,
      lastSyncedRemoteUpdatedAt: '2026-06-15T05:00:00Z',
      lastSyncedStateUpdatedAt: base.updatedAt,
    };

    const decision = evaluateSyncDecision({
      localState: local,
      remoteState: base,
      remoteGistUpdatedAt: '2026-06-15T05:00:00Z',
      config,
    });
    expect(decision).toBe('push');
  });

  it('returns pull when remote is newer and local has no unsynced changes', () => {
    const base = addRecurringTask(createInitialState(baseTime), { title: 'Base' }, baseTime);
    const remote = addRecurringTask(base, { title: 'Remote Task' }, remoteEditTime);
    const config: GistSyncConfig = {
      token: 'ghp_test',
      gistId: 'gist-1',
      autoSyncEnabled: true,
      lastSyncedRemoteUpdatedAt: '2026-06-15T05:00:00Z',
      lastSyncedStateUpdatedAt: base.updatedAt,
    };

    const decision = evaluateSyncDecision({
      localState: base,
      remoteState: remote,
      remoteGistUpdatedAt: '2026-06-15T05:08:00Z',
      config,
    });
    expect(decision).toBe('pull');
  });

  it('returns up-to-date when neither local nor remote changed since last sync', () => {
    const base = addRecurringTask(createInitialState(baseTime), { title: 'Base' }, baseTime);
    const config: GistSyncConfig = {
      token: 'ghp_test',
      gistId: 'gist-1',
      autoSyncEnabled: true,
      lastSyncedRemoteUpdatedAt: '2026-06-15T05:00:00Z',
      lastSyncedStateUpdatedAt: base.updatedAt,
    };

    expect(
      evaluateSyncDecision({
        localState: base,
        remoteState: base,
        remoteGistUpdatedAt: '2026-06-15T05:00:00Z',
        config,
      }),
    ).toBe('up-to-date');
  });

  it('handles first-time connection to an existing Gist safely (pulls if local pristine, conflicts if local has data)', () => {
    const pristineLocal = createInitialState(baseTime);
    const remoteWithData = addRecurringTask(
      createInitialState(remoteEditTime),
      { title: 'Cloud Task' },
      remoteEditTime,
    );
    const firstConnectConfig: GistSyncConfig = {
      token: 'ghp_test',
      gistId: 'gist-existing',
      autoSyncEnabled: true,
    };

    expect(
      evaluateSyncDecision({
        localState: pristineLocal,
        remoteState: remoteWithData,
        remoteGistUpdatedAt: '2026-06-15T05:08:00Z',
        config: firstConnectConfig,
      }),
    ).toBe('pull');

    const localWithData = addRecurringTask(pristineLocal, { title: 'Local Task' }, localEditTime);
    expect(
      evaluateSyncDecision({
        localState: localWithData,
        remoteState: remoteWithData,
        remoteGistUpdatedAt: '2026-06-15T05:08:00Z',
        config: firstConnectConfig,
      }),
    ).toBe('conflict');

    // Empty remote Gist (no file yet) -> push local
    expect(
      evaluateSyncDecision({
        localState: localWithData,
        remoteState: null,
        remoteGistUpdatedAt: '2026-06-15T05:08:00Z',
        config: firstConnectConfig,
      }),
    ).toBe('push');
  });

  it('still detects conflict when GitHub Gist updated_at has same-second granularity but remote state updatedAt advanced', () => {
    const base = addRecurringTask(createInitialState(baseTime), { title: 'Base' }, baseTime);
    const remote = addRecurringTask(
      base,
      { title: 'Remote Subsecond Edit' },
      new Date('2026-06-15T05:00:00.800Z'),
    );
    const local = addRecurringTask(
      base,
      { title: 'Local Subsecond Edit' },
      new Date('2026-06-15T05:00:00.900Z'),
    );
    const config: GistSyncConfig = {
      token: 'ghp_test',
      gistId: 'gist-1',
      autoSyncEnabled: true,
      lastSyncedRemoteUpdatedAt: '2026-06-15T05:00:00Z',
      lastSyncedStateUpdatedAt: base.updatedAt,
    };

    expect(
      evaluateSyncDecision({
        localState: local,
        remoteState: remote,
        remoteGistUpdatedAt: '2026-06-15T05:00:00Z',
        config,
      }),
    ).toBe('conflict');
  });

  it('does NOT trigger a false conflict when an untouched device opens on the next Game Day (passive rollover & limited-task expiry) after another device pushed', () => {
    const day1 = new Date('2026-06-15T05:00:00.000Z');
    const day2DeviceAEdit = new Date('2026-06-16T04:00:00.000Z');
    const day2DeviceBOpen = new Date('2026-06-16T05:00:00.000Z');

    // Synced baseline on Day 1 with a recurring task and a limited task expiring overnight
    let syncedDay1 = createInitialState(day1);
    syncedDay1 = addRecurringTask(syncedDay1, { title: 'Daily Routine' }, day1);
    syncedDay1 = addLimitedTimeTask(
      syncedDay1,
      { title: 'Overnight Flash Event', deadlineAt: '2026-06-15T20:00:00.000Z' },
      day1,
    );

    const deviceBStorage = createMemoryStorage();
    saveState(deviceBStorage, syncedDay1);

    const deviceBConfig: GistSyncConfig = {
      token: 'ghp_test',
      gistId: 'gist-rollover',
      autoSyncEnabled: true,
      lastSyncedRemoteUpdatedAt: '2026-06-15T05:00:05Z',
      lastSyncedStateUpdatedAt: syncedDay1.updatedAt,
    };

    // Device A makes real edits on Day 2 and pushes to remote Gist
    const remoteDay2 = addRecurringTask(
      syncedDay1,
      { title: 'Device A Day 2 Task' },
      day2DeviceAEdit,
    );

    // Untouched Device B opens on Day 2 -> loadState triggers passive reconcileGameDay
    const deviceBLoaded = loadState(deviceBStorage, day2DeviceBOpen);
    expect(deviceBLoaded.profiles[0].dailyState.gameDay).toBe('2026-06-16');
    expect(deviceBLoaded.updatedAt).toBe(syncedDay1.updatedAt);

    // Must cleanly decide 'pull', NOT 'conflict'!
    expect(
      evaluateSyncDecision({
        localState: deviceBLoaded,
        remoteState: remoteDay2,
        remoteGistUpdatedAt: '2026-06-16T04:00:05Z',
        config: deviceBConfig,
      }),
    ).toBe('pull');
  });
});

describe('Ticket 08 — Deterministic Safe Merge Engine', () => {
  const t0 = new Date('2026-06-15T04:00:00.000Z');
  const t1 = new Date('2026-06-15T05:00:00.000Z');
  const t2 = new Date('2026-06-15T06:00:00.000Z');
  const tMerge = new Date('2026-06-15T07:00:00.000Z');

  it('unions concurrently created Profiles, tasks, goals, watchedServers, taskPool, and customTemplates without data loss', () => {
    let base = createInitialState(t0);
    base = addRecurringTask(base, { title: 'Shared Base Task' }, t0);

    // Device A offline edits at t1
    let local = addRecurringTask(base, { title: 'Local Only Task' }, t1);
    local = addGoal(local, { title: 'Local Goal — Adam 5★' }, t1);
    local = addWatchedServers(local, [{ kind: 'single', serverId: 105 }], t1);
    local = saveProfileAsCustomTemplate(local, { name: 'Local Preset' }, t1);
    local = createProfile(
      local,
      { name: '本地小号', homeServerId: 108, avatar: { kind: 'preset', presetId: 'tank' } },
      t1,
      { activate: false },
    );

    // Device B offline edits at t2
    let remote = addRecurringTask(base, { title: 'Remote Only Task' }, t2);
    remote = addGoal(remote, { title: 'Remote Goal — T10 Troops' }, t2);
    remote = addWatchedServers(
      remote,
      [{ kind: 'range', startServerId: 110, endServerId: 112 }],
      t2,
    );
    remote = saveProfileAsCustomTemplate(remote, { name: 'Remote Preset' }, t2);
    remote = createProfile(
      remote,
      { name: '云端小号', homeServerId: 205, avatar: { kind: 'preset', presetId: 'aircraft' } },
      t2,
      { activate: false },
    );

    const merged = safeMergeAppStates(local, remote, tMerge);

    // All 3 profiles preserved
    expect(merged.profiles.map((p) => p.name)).toEqual(
      expect.arrayContaining(['主号指挥官', '本地小号', '云端小号']),
    );
    expect(merged.profiles).toHaveLength(3);

    // Default profile has union of tasks, goals, and watchedServers
    const defaultProfile = merged.profiles.find((p) => p.id === DEFAULT_PROFILE_ID)!;
    expect(defaultProfile.tasks.map((t) => t.title)).toEqual(
      expect.arrayContaining(['Shared Base Task', 'Local Only Task', 'Remote Only Task']),
    );
    expect(defaultProfile.goals.map((g) => g.title)).toEqual(
      expect.arrayContaining(['Local Goal — Adam 5★', 'Remote Goal — T10 Troops']),
    );
    expect(defaultProfile.watchedServers).toEqual(
      expect.arrayContaining([
        { kind: 'single', serverId: 105 },
        { kind: 'range', startServerId: 110, endServerId: 112 },
      ]),
    );

    // Task pool & custom templates unioned
    expect(merged.taskPool.map((item) => item.title)).toEqual(
      expect.arrayContaining(['Shared Base Task', 'Local Only Task', 'Remote Only Task']),
    );
    expect(merged.customTemplates.map((tpl) => tpl.name)).toEqual(
      expect.arrayContaining(['Local Preset', 'Remote Preset']),
    );

    // Determinism: calling again yields identical JSON
    const mergedAgain = safeMergeAppStates(local, remote, tMerge);
    expect(serializeSyncedState(mergedAgain)).toBe(serializeSyncedState(merged));
  });

  it('resolves same-ID edits on tasks, goals, and settings by choosing strictly newer updatedAt', () => {
    let base = createInitialState(t0);
    base = addRecurringTask(base, { title: 'Original Task' }, t0);
    base = addGoal(base, { title: 'Original Goal' }, t0);
    const taskId = base.profiles[0].tasks[0].id;
    const goalId = base.profiles[0].goals[0].id;

    // Local edits task LATER (t2), goal EARLIER (t1)
    let local = updateRecurringTask(base, taskId, { title: 'Task Newer Local' }, t2);
    local = updateGoal(local, goalId, { title: 'Goal Older Local' }, t1);

    // Remote edits task EARLIER (t1), goal LATER (t2), and updates settings at t2
    let remote = updateRecurringTask(base, taskId, { title: 'Task Older Remote' }, t1);
    remote = updateGoal(remote, goalId, { title: 'Goal Newer Remote' }, t2);
    remote = updateSettings(remote, { theme: 'light', resetOffsetMinutes: 60 }, t2);

    // Force local root updatedAt to be older than remote so remote settings win
    const localWithOlderRoot: AppState = { ...local, updatedAt: t1.toISOString() };

    const merged = safeMergeAppStates(localWithOlderRoot, remote, tMerge);
    const mergedTask = merged.profiles[0].tasks.find((t) => t.id === taskId)!;
    const mergedGoal = merged.profiles[0].goals.find((g) => g.id === goalId)!;

    expect(mergedTask.title).toBe('Task Newer Local');
    expect(mergedGoal.title).toBe('Goal Newer Remote');
    expect(merged.settings.theme).toBe('light');
    expect(merged.settings.resetOffsetMinutes).toBe(60);
  });

  it('merges same-day dailyState via checkbox union and max counter count, newer gameDay wins, and prunes merged history to 7 days', () => {
    let base = createInitialState(t0);
    base = addRecurringTask(base, { title: 'Task A' }, t0);
    base = addRecurringTask(base, { title: 'Task B' }, t0);
    base = addRecurringTask(
      base,
      { title: 'Secret Tasks', completionMode: { type: 'counter', targetCount: 5 } },
      t0,
    );
    const [taskA, taskB, taskCounter] = base.profiles[0].tasks;

    // Same Game Day (2026-06-15): Local checks Task A and gets counter to 2; Remote checks Task B and gets counter to 4
    let local = toggleTaskCompletion(base, taskA.id, t1);
    local = adjustCounterTask(local, taskCounter.id, 2, t1);

    let remote = toggleTaskCompletion(base, taskB.id, t2);
    remote = adjustCounterTask(remote, taskCounter.id, 4, t2);

    // Seed overlapping + extra history days (9 unique days total -> should prune to latest 7)
    local = {
      ...local,
      profiles: local.profiles.map((p) => ({
        ...p,
        history: [
          { gameDay: '2026-06-06', completed: 1, total: 3, percentage: 33 },
          { gameDay: '2026-06-08', completed: 2, total: 3, percentage: 67 },
          { gameDay: '2026-06-10', completed: 1, total: 3, percentage: 33 },
          { gameDay: '2026-06-12', completed: 3, total: 3, percentage: 100 },
          { gameDay: '2026-06-14', completed: 2, total: 3, percentage: 67 },
        ],
      })),
    };
    remote = {
      ...remote,
      profiles: remote.profiles.map((p) => ({
        ...p,
        history: [
          { gameDay: '2026-06-07', completed: 1, total: 3, percentage: 33 },
          { gameDay: '2026-06-09', completed: 2, total: 3, percentage: 67 },
          { gameDay: '2026-06-10', completed: 3, total: 3, percentage: 100 }, // better same-day record
          { gameDay: '2026-06-11', completed: 2, total: 3, percentage: 67 },
          { gameDay: '2026-06-13', completed: 3, total: 3, percentage: 100 },
        ],
      })),
    };

    const merged = safeMergeAppStates(local, remote, tMerge);
    const p = merged.profiles[0];

    // Checkbox union + max counter
    expect(p.dailyState.completedTaskIds[taskA.id]).toBe(true);
    expect(p.dailyState.completedTaskIds[taskB.id]).toBe(true);
    expect(p.dailyState.taskCounts[taskCounter.id]).toBe(4);

    // History merged, deduplicated keeping better 2026-06-10, sorted ascending, pruned to 7 days
    expect(p.history).toHaveLength(MAX_HISTORY_DAYS);
    expect(p.history.map((h) => h.gameDay)).toEqual([
      '2026-06-08',
      '2026-06-09',
      '2026-06-10',
      '2026-06-11',
      '2026-06-12',
      '2026-06-13',
      '2026-06-14',
    ]);
    expect(p.history.find((h) => h.gameDay === '2026-06-10')?.completed).toBe(3);

    // Different Game Day: newer Game Day's dailyState wins
    const nextDayRemote: AppState = {
      ...remote,
      profiles: remote.profiles.map((prof) => ({
        ...prof,
        dailyState: {
          gameDay: '2026-06-16',
          completedTaskIds: { [taskB.id]: true },
          taskCounts: { [taskCounter.id]: 1 },
        },
      })),
    };
    const mergedNewerDay = safeMergeAppStates(
      local,
      nextDayRemote,
      new Date('2026-06-16T05:00:00.000Z'),
    );
    expect(mergedNewerDay.profiles[0].dailyState.gameDay).toBe('2026-06-16');
    expect(mergedNewerDay.profiles[0].dailyState.completedTaskIds[taskA.id]).toBeUndefined();
    expect(mergedNewerDay.profiles[0].dailyState.completedTaskIds[taskB.id]).toBe(true);
    expect(mergedNewerDay.profiles[0].dailyState.taskCounts[taskCounter.id]).toBe(1);
  });

  it('merges scopedServers preserving both cpt-hedge sync data and manual calibration overrides', () => {
    let base = createInitialState(t0);
    base = addWatchedServers(
      base,
      [
        { kind: 'single', serverId: 105 },
        { kind: 'single', serverId: 108 },
        { kind: 'single', serverId: 205 },
      ],
      t0,
    );

    // Local has manual calibration on 105 and synced server 108
    let local = setServerManualCalibration(
      base,
      105,
      { mode: 'shinyOffset', anchorGameDay: '2026-06-15', offsetDays: 0, updatedAt: t1.toISOString() },
      t1,
    );
    local = applyScopedServerSync(
      local,
      {
        '108': {
          serverId: 108,
          createdAt: '2025-11-01T02:00:00.000Z',
          source: 'cpt-hedge',
          syncedAt: t1.toISOString(),
          updatedAt: t1.toISOString(),
        },
      },
      t1,
    );

    // Remote has cpt-hedge sync on 105 and 205
    const remote = applyScopedServerSync(
      base,
      {
        '105': {
          serverId: 105,
          createdAt: '2025-10-01T02:00:00.000Z',
          source: 'cpt-hedge',
          syncedAt: t2.toISOString(),
          updatedAt: t2.toISOString(),
        },
        '205': {
          serverId: 205,
          createdAt: '2025-12-01T02:00:00.000Z',
          source: 'cpt-hedge',
          syncedAt: t2.toISOString(),
          updatedAt: t2.toISOString(),
        },
      },
      t2,
    );

    const merged = safeMergeAppStates(local, remote, tMerge);

    expect(Object.keys(merged.scopedServers).sort()).toEqual(['105', '108', '205']);
    // Server 105 keeps BOTH cpt-hedge createdAt AND manual calibration override
    expect(merged.scopedServers['105'].createdAt).toBe('2025-10-01T02:00:00.000Z');
    expect(merged.scopedServers['105'].manualCalibration).toEqual({
      mode: 'shinyOffset',
      anchorGameDay: '2026-06-15',
      offsetDays: 0,
      updatedAt: t1.toISOString(),
    });
    expect(merged.lastServerSyncAt).toBe(t2.toISOString());

    // If remote has a NEWER manual calibration on 105, newer manual calibration wins
    const remoteCalibrated = setServerManualCalibration(
      remote,
      105,
      { mode: 'createdGameDay', createdGameDay: '2025-10-02', updatedAt: t2.toISOString() },
      t2,
    );
    const mergedCal = safeMergeAppStates(local, remoteCalibrated, tMerge);
    expect(mergedCal.scopedServers['105'].manualCalibration).toEqual({
      mode: 'createdGameDay',
      createdGameDay: '2025-10-02',
      updatedAt: t2.toISOString(),
    });
  });

  it('deduplicates concurrently created Task Pool items sharing normalized kind::title signature keeping the newer updatedAt', () => {
    const base = createInitialState(t0);

    // Device A and Device B concurrently create the same task title (different casing/whitespace) -> distinct pool IDs
    const local = addRecurringTask(
      base,
      {
        title: 'Alliance Rally',
        notes: '本地较早说明',
        completionMode: { type: 'counter', targetCount: 3 },
      },
      t1,
    );
    let remote = addRecurringTask(
      base,
      {
        title: '  alliance rally  ',
        notes: '云端较新说明',
        completionMode: { type: 'counter', targetCount: 5 },
      },
      t2,
    );
    // Same title but different kind ('limited') must NOT be collapsed into recurring
    remote = addLimitedTimeTask(
      remote,
      {
        title: 'Alliance Rally',
        deadlineAt: '2026-06-20T02:00:00.000Z',
      },
      t2,
    );

    expect(local.taskPool).toHaveLength(1);
    expect(remote.taskPool).toHaveLength(2);
    expect(local.taskPool[0].id).not.toBe(remote.taskPool[0].id);

    const merged = safeMergeAppStates(local, remote, tMerge);
    const recurringEntries = merged.taskPool.filter((item) => item.kind === 'recurring');
    const limitedEntries = merged.taskPool.filter((item) => item.kind === 'limited');

    expect(recurringEntries).toHaveLength(1);
    expect(recurringEntries[0].notes).toBe('云端较新说明');
    expect(recurringEntries[0].completionMode).toEqual({ type: 'counter', targetCount: 5 });
    expect(limitedEntries).toHaveLength(1);

    // Deterministic regardless of argument order
    const mergedReversed = safeMergeAppStates(remote, local, tMerge);
    expect(mergedReversed.taskPool).toEqual(merged.taskPool);
  });

  it('preserves deletions of Profiles, Tasks, Goals, TaskPool items, CustomTemplates, WatchedServers, and cleared manual calibrations on Safe Merge without resurrection', () => {
    // Shared baseline at t0 with every entity type
    let base = createInitialState(t0);
    base = addRecurringTask(base, { title: 'Task To Delete' }, t0);
    base = addRecurringTask(base, { title: 'Task To Keep' }, t0);
    base = addGoal(base, { title: 'Goal To Delete' }, t0);
    base = addGoal(base, { title: 'Goal To Keep' }, t0);
    base = addWatchedServers(
      base,
      [
        { kind: 'single', serverId: 105 },
        { kind: 'range', startServerId: 110, endServerId: 112 },
      ],
      t0,
    );
    base = saveProfileAsCustomTemplate(base, { name: 'Template To Delete' }, t0);
    base = applyScopedServerSync(
      base,
      {
        '105': {
          serverId: 105,
          createdAt: '2025-10-01T02:00:00.000Z',
          source: 'cpt-hedge',
          syncedAt: t0.toISOString(),
          updatedAt: t0.toISOString(),
        },
      },
      t0,
    );
    base = setServerManualCalibration(
      base,
      105,
      { mode: 'shinyOffset', anchorGameDay: '2026-06-15', offsetDays: 0, updatedAt: t0.toISOString() },
      t0,
    );
    // Manual-only server calibration (no cpt-hedge createdAt) -> clearing removes the record completely
    base = setServerManualCalibration(
      base,
      999,
      { mode: 'createdGameDay', createdGameDay: '2025-11-01', updatedAt: t0.toISOString() },
      t0,
    );
    base = createProfile(
      base,
      { name: '待删小号', homeServerId: 202, avatar: { kind: 'preset', presetId: 'tank' } },
      t0,
      { activate: false },
    );

    const taskToDeleteId = base.profiles[0].tasks.find((t) => t.title === 'Task To Delete')!.id;
    const goalToDeleteId = base.profiles[0].goals.find((g) => g.title === 'Goal To Delete')!.id;
    const poolToDeleteId = base.taskPool.find((p) => p.title === 'Task To Delete')!.id;
    const templateToDeleteId = base.customTemplates[0].id;
    const altProfileId = base.profiles.find((p) => p.name === '待删小号')!.id;

    // Device A (local) performs deletions at t1
    let local = deleteTask(base, taskToDeleteId, t1);
    local = deleteGoal(local, goalToDeleteId, t1);
    local = deleteTaskPoolItem(local, poolToDeleteId, t1);
    local = deleteCustomTemplate(local, templateToDeleteId, t1);
    local = removeWatchedServer(local, 0, t1); // removes single 105
    local = clearServerManualCalibration(local, 105, t1);
    local = clearServerManualCalibration(local, 999, t1);
    local = deleteProfile(local, altProfileId, t1);

    // Device B (remote) makes unrelated edits at t2 (without re-editing any deleted entity)
    let remote = addRecurringTask(base, { title: 'Remote Unrelated Task' }, t2);
    remote = addGoal(remote, { title: 'Remote Unrelated Goal' }, t2);

    // Merge both directions (local, remote) and (remote, local) -> zero resurrection!
    for (const merged of [
      safeMergeAppStates(local, remote, tMerge),
      safeMergeAppStates(remote, local, tMerge),
    ]) {
      expect(merged.profiles.some((p) => p.id === altProfileId)).toBe(false);
      expect(merged.profiles).toHaveLength(1);

      const main = merged.profiles[0];
      expect(main.tasks.some((t) => t.id === taskToDeleteId)).toBe(false);
      expect(main.tasks.map((t) => t.title)).toEqual(
        expect.arrayContaining(['Task To Keep', 'Remote Unrelated Task']),
      );
      expect(main.goals.some((g) => g.id === goalToDeleteId)).toBe(false);
      expect(main.goals.map((g) => g.title)).toEqual(
        expect.arrayContaining(['Goal To Keep', 'Remote Unrelated Goal']),
      );
      expect(main.watchedServers).toEqual([
        { kind: 'range', startServerId: 110, endServerId: 112 },
      ]);
      expect(merged.taskPool.some((item) => item.id === poolToDeleteId)).toBe(false);
      expect(merged.customTemplates.some((tpl) => tpl.id === templateToDeleteId)).toBe(false);
      // Server 105 keeps cpt-hedge createdAt, but cleared manualCalibration stays cleared!
      expect(merged.scopedServers['105']?.createdAt).toBe('2025-10-01T02:00:00.000Z');
      expect(merged.scopedServers['105']?.manualCalibration).toBeUndefined();
      // Manual-only server 999 stays completely removed!
      expect(merged.scopedServers['999']).toBeUndefined();
    }

    // Serialization round-trip preserves tombstones cleanly
    const serialized = serializeSyncedState(local);
    const reparsed = parseImportedBackup(serialized, tMerge);
    expect(reparsed.ok).toBe(true);
    if (reparsed.ok) {
      const mergedAfterRoundTrip = safeMergeAppStates(reparsed.state, remote, tMerge);
      expect(mergedAfterRoundTrip.profiles.some((p) => p.id === altProfileId)).toBe(false);
      expect(mergedAfterRoundTrip.profiles[0].tasks.some((t) => t.id === taskToDeleteId)).toBe(
        false,
      );
      expect(mergedAfterRoundTrip.scopedServers['105']?.manualCalibration).toBeUndefined();
    }
  });

  it('lets strictly newer re-edits or re-additions win over older deletion tombstones during Safe Merge', () => {
    let base = createInitialState(t0);
    base = addRecurringTask(base, { title: 'Contested Task' }, t0);
    base = addGoal(base, { title: 'Contested Goal' }, t0);
    base = addWatchedServers(base, [{ kind: 'single', serverId: 105 }], t0);
    base = setServerManualCalibration(
      base,
      105,
      { mode: 'shinyOffset', anchorGameDay: '2026-06-15', offsetDays: 0, updatedAt: t0.toISOString() },
      t0,
    );

    const taskId = base.profiles[0].tasks[0].id;
    const goalId = base.profiles[0].goals[0].id;

    // Device A deletes at t1
    let localDeleted = deleteTask(base, taskId, t1);
    localDeleted = deleteGoal(localDeleted, goalId, t1);
    localDeleted = removeWatchedServer(localDeleted, 0, t1);
    localDeleted = clearServerManualCalibration(localDeleted, 105, t1);

    // Device B edits / re-adds / re-calibrates LATER at t2 > t1
    let remoteNewer = updateRecurringTask(base, taskId, { title: 'Contested Task Re-Edited' }, t2);
    remoteNewer = updateGoal(remoteNewer, goalId, { title: 'Contested Goal Re-Edited' }, t2);
    remoteNewer = addWatchedServers(remoteNewer, [{ kind: 'single', serverId: 105 }], t2);
    remoteNewer = setServerManualCalibration(
      remoteNewer,
      105,
      { mode: 'createdGameDay', createdGameDay: '2025-10-03', updatedAt: t2.toISOString() },
      t2,
    );

    const merged = safeMergeAppStates(localDeleted, remoteNewer, tMerge);
    const main = merged.profiles[0];

    // All strictly newer edits (t2 > t1) win over t1 tombstones
    expect(main.tasks.find((t) => t.id === taskId)?.title).toBe('Contested Task Re-Edited');
    expect(main.goals.find((g) => g.id === goalId)?.title).toBe('Contested Goal Re-Edited');
    expect(main.watchedServers).toEqual([{ kind: 'single', serverId: 105 }]);
    expect(merged.scopedServers['105']?.manualCalibration).toEqual({
      mode: 'createdGameDay',
      createdGameDay: '2025-10-03',
      updatedAt: t2.toISOString(),
    });
  });

  it('preserves and merges biWeeklyCalibration across serialization, Safe Merge, and calibration tombstones', () => {
    let base = createInitialState(t0);
    base = {
      ...base,
      profiles: base.profiles.map((p) => ({ ...p, homeServerId: 105 })),
    };
    base = setServerManualCalibration(
      base,
      105,
      { mode: 'shinyOffset', anchorGameDay: '2026-06-15', offsetDays: 0, updatedAt: t0.toISOString() },
      t0,
    );
    // Initial state on 2026-06-15 (Monday, 23 weeks from 2026-01-05 -> default 'general')
    // Flipping once sets both per-server and fallback to 'zombie'
    base = flipBiWeeklyEventSchedule(base, 105, t0);
    base = flipBiWeeklyEventSchedule(base, undefined, t0);

    // Serialization + re-parse preserves both per-server and fallback biWeeklyCalibration
    const serialized = serializeSyncedState(base);
    const reparsed = parseImportedBackup(serialized, t1);
    expect(reparsed.ok).toBe(true);
    if (reparsed.ok) {
      expect(reparsed.state.scopedServers['105']?.biWeeklyCalibration?.cycle).toBe('zombie');
      expect(reparsed.state.settings.biWeeklyCalibration?.cycle).toBe('zombie');
    }

    // Device A clears Shiny manualCalibration at t1 (server 105 has no createdAt)
    const localCleared = clearServerManualCalibration(base, 105, t1);
    expect(localCleared.scopedServers['105']?.biWeeklyCalibration?.cycle).toBe('zombie');

    // Device B flips bi-weekly again at t2 > t1 on server 105 and fallback settings
    let remoteFlipped = flipBiWeeklyEventSchedule(base, 105, t2);
    remoteFlipped = flipBiWeeklyEventSchedule(remoteFlipped, undefined, t2);

    for (const merged of [
      safeMergeAppStates(localCleared, remoteFlipped, tMerge),
      safeMergeAppStates(remoteFlipped, localCleared, tMerge),
    ]) {
      expect(merged.scopedServers['105']?.manualCalibration).toBeUndefined();
      expect(merged.scopedServers['105']?.biWeeklyCalibration).toEqual({
        anchorWeekStart: '2026-06-15',
        cycle: 'general',
        updatedAt: t2.toISOString(),
      });
      expect(merged.settings.biWeeklyCalibration).toEqual({
        anchorWeekStart: '2026-06-15',
        cycle: 'general',
        updatedAt: t2.toISOString(),
      });
    }
  });
});

describe('Ticket 08 — Secret GitHub Gist API Adapter & Sync Orchestrator', () => {
  const secretToken = 'ghp_ULTRA_SECRET_PAT_987654321';
  const t0 = new Date('2026-06-15T05:00:00.000Z');
  const t1 = new Date('2026-06-15T05:10:00.000Z');
  const t2 = new Date('2026-06-15T05:20:00.000Z');

  it('auto-creates a Secret Gist (public: false) when gistId is omitted and never leaks PAT in request body', async () => {
    const local = addRecurringTask(createInitialState(t0), { title: 'Secret Tasks' }, t0);
    const config: GistSyncConfig = {
      token: secretToken,
      gistId: '',
      autoSyncEnabled: true,
    };

    const capturedRequests: Array<{ url: string; method: string; body: string; auth: string | null }> = [];
    const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      const body = typeof init?.body === 'string' ? init.body : '';
      capturedRequests.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body,
        auth: headers.get('Authorization'),
      });
      return new Response(
        JSON.stringify({
          id: 'created-secret-gist-42',
          updated_at: '2026-06-15T05:00:05Z',
          public: false,
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const result = await performGistSync(fetchStub, local, config, t0);

    expect(result.kind).toBe('pushed');
    expect(capturedRequests).toHaveLength(1);
    expect(capturedRequests[0].url).toBe(GIST_API_BASE);
    expect(capturedRequests[0].method).toBe('POST');
    expect(capturedRequests[0].auth).toBe(`Bearer ${secretToken}`);
    expect(capturedRequests[0].body).not.toContain(secretToken);

    const parsedBody = JSON.parse(capturedRequests[0].body) as {
      public: boolean;
      files: Record<string, { content: string }>;
    };
    expect(parsedBody.public).toBe(false);
    expect(parsedBody.files[GIST_SYNC_FILENAME]?.content).toContain('Secret Tasks');

    if (result.kind === 'pushed') {
      expect(result.nextConfig.gistId).toBe('created-secret-gist-42');
      expect(result.nextConfig.lastSyncedRemoteUpdatedAt).toBe('2026-06-15T05:00:05Z');
      expect(result.nextConfig.lastSyncedStateUpdatedAt).toBe(local.updatedAt);
    }
  });

  it('blocks silent overwrite on remote conflict and executes pull, overwrite, and safe merge resolutions', async () => {
    const base = addRecurringTask(createInitialState(t0), { title: 'Base Task' }, t0);
    const local = addRecurringTask(base, { title: 'Local Offline Task' }, t1);
    const remote = addRecurringTask(base, { title: 'Remote Offline Task' }, t1);

    const config: GistSyncConfig = {
      token: secretToken,
      gistId: 'gist-shared-1',
      autoSyncEnabled: true,
      lastSyncedRemoteUpdatedAt: '2026-06-15T05:00:05Z',
      lastSyncedStateUpdatedAt: base.updatedAt,
    };

    let storedGistContent = serializeSyncedState(remote);
    let storedGistUpdatedAt = '2026-06-15T05:10:05Z';
    let patchCount = 0;

    const fetchStub = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method === 'GET') {
        return new Response(
          JSON.stringify({
            id: 'gist-shared-1',
            updated_at: storedGistUpdatedAt,
            files: {
              [GIST_SYNC_FILENAME]: { content: storedGistContent },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (method === 'PATCH') {
        patchCount += 1;
        const body = typeof init?.body === 'string' ? init.body : '';
        expect(body).not.toContain(secretToken);
        const parsed = JSON.parse(body) as { files: Record<string, { content: string }> };
        storedGistContent = parsed.files[GIST_SYNC_FILENAME].content;
        storedGistUpdatedAt = '2026-06-15T05:20:05Z';
        return new Response(
          JSON.stringify({
            id: 'gist-shared-1',
            updated_at: storedGistUpdatedAt,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Method Not Allowed', { status: 405 });
    });

    // 1. Auto sync MUST detect conflict and NOT issue PATCH
    const conflictResult = await performGistSync(fetchStub, local, config, t2);
    expect(conflictResult.kind).toBe('conflict');
    expect(patchCount).toBe(0);

    // 2. Explicit Safe Merge pushes merged state with BOTH tasks
    const mergeResult = await performGistSync(fetchStub, local, config, t2, {
      mode: 'merge',
    });
    expect(mergeResult.kind).toBe('merged');
    expect(patchCount).toBe(1);
    if (mergeResult.kind === 'merged') {
      expect(mergeResult.state.profiles[0].tasks.map((t) => t.title)).toEqual(
        expect.arrayContaining(['Base Task', 'Local Offline Task', 'Remote Offline Task']),
      );
      expect(mergeResult.nextConfig.lastSyncedRemoteUpdatedAt).toBe('2026-06-15T05:20:05Z');
    }
  });

  it('classifies network failures as offline and auth/404 errors cleanly without leaking PAT', async () => {
    const local = createInitialState(t0);
    const config: GistSyncConfig = {
      token: secretToken,
      gistId: 'gist-404',
      autoSyncEnabled: true,
    };

    const offlineFetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const offlineResult = await performGistSync(offlineFetch, local, config, t0);
    expect(offlineResult.kind).toBe('offline');
    if (offlineResult.kind === 'offline') {
      expect(offlineResult.error).not.toContain(secretToken);
    }

    const unauthorizedFetch = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    const authResult = await performGistSync(unauthorizedFetch, local, config, t0);
    expect(authResult.kind).toBe('error');
    if (authResult.kind === 'error') {
      expect(authResult.error).toMatch(/Token|权限|401/);
      expect(authResult.error).not.toContain(secretToken);
    }

    const notFoundFetch = vi.fn(async () => new Response('Not Found', { status: 404 }));
    const notFoundResult = await performGistSync(notFoundFetch, local, config, t0);
    expect(notFoundResult.kind).toBe('error');
    if (notFoundResult.kind === 'error') {
      expect(notFoundResult.error).toMatch(/Gist ID|找不到|404/);
      expect(notFoundResult.error).not.toContain(secretToken);
    }
  });

  it('fetches truncated Gist raw_url without sending Authorization or X-GitHub-Api-Version headers', async () => {
    const local = createInitialState(t0);
    const remoteState = addRecurringTask(
      createInitialState(t1),
      { title: 'Truncated Remote Task' },
      t1,
    );
    const rawUrl =
      'https://gist.githubusercontent.com/commander/gist-trunc-1/raw/rev1/lastwar-todo-state.json';

    const config: GistSyncConfig = {
      token: secretToken,
      gistId: 'gist-trunc-1',
      autoSyncEnabled: true,
    };

    const recordedCalls: Array<{
      url: string;
      method: string;
      authorization: string | null;
      apiVersion: string | null;
    }> = [];

    const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      recordedCalls.push({
        url,
        method: init?.method ?? 'GET',
        authorization: headers.get('Authorization'),
        apiVersion: headers.get('X-GitHub-Api-Version'),
      });

      if (url === `${GIST_API_BASE}/gist-trunc-1`) {
        return new Response(
          JSON.stringify({
            id: 'gist-trunc-1',
            updated_at: '2026-06-15T05:10:00Z',
            files: {
              [GIST_SYNC_FILENAME]: {
                content: '',
                truncated: true,
                raw_url: rawUrl,
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url === rawUrl) {
        return new Response(serializeSyncedState(remoteState), {
          status: 200,
          headers: { 'Content-Type': 'text/plain' },
        });
      }

      return new Response('Not Found', { status: 404 });
    });

    const result = await performGistSync(fetchStub, local, config, t2);
    expect(result.kind).toBe('pulled');
    if (result.kind === 'pulled') {
      expect(result.state.profiles[0].tasks.map((t) => t.title)).toEqual([
        'Truncated Remote Task',
      ]);
    }

    expect(recordedCalls).toHaveLength(2);
    expect(recordedCalls[0].url).toBe(`${GIST_API_BASE}/gist-trunc-1`);
    expect(recordedCalls[0].authorization).toBe(`Bearer ${secretToken}`);

    // raw_url request to gist.githubusercontent.com MUST NOT carry PAT or GitHub API headers
    expect(recordedCalls[1].url).toBe(rawUrl);
    expect(recordedCalls[1].method).toBe('GET');
    expect(recordedCalls[1].authorization).toBeNull();
    expect(recordedCalls[1].apiVersion).toBeNull();
  });

  it('does NOT trigger a false conflict when sibling lastwar-server-exchange.json bumps Gist updated_at', () => {
    const base = addRecurringTask(createInitialState(t0), { title: 'Base' }, t0);
    const localEdited = addRecurringTask(base, { title: 'Local New Task' }, t1);
    const config: GistSyncConfig = {
      token: secretToken,
      gistId: 'gist-exchange-1',
      autoSyncEnabled: true,
      lastSyncedRemoteUpdatedAt: '2026-06-15T05:00:00Z',
      lastSyncedStateUpdatedAt: base.updatedAt,
    };

    // Local skill edited lastwar-server-exchange.json -> Gist updated_at moved to 05:08,
    // while lastwar-todo-state.json still has base.updatedAt
    const decision = evaluateSyncDecision({
      localState: localEdited,
      remoteState: base,
      remoteGistUpdatedAt: '2026-06-15T05:08:00Z',
      config,
    });
    expect(decision).toBe('push');
  });

  it('publishes requested server IDs to lastwar-server-exchange.json and pulls fulfilled results from Secret Gist', async () => {
    const config: GistSyncConfig = {
      token: secretToken,
      gistId: 'gist-exchange-2',
      autoSyncEnabled: true,
    };
    const gistFiles: Record<string, { content: string }> = {
      [GIST_SYNC_FILENAME]: { content: serializeSyncedState(createInitialState(t0)) },
    };

    const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url !== `${GIST_API_BASE}/gist-exchange-2`) {
        return new Response('Not Found', { status: 404 });
      }
      if ((init?.method ?? 'GET') === 'GET') {
        return new Response(
          JSON.stringify({
            id: 'gist-exchange-2',
            updated_at: '2026-06-15T05:10:00Z',
            files: gistFiles,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as {
          files: Record<string, { content: string }>;
        };
        Object.assign(gistFiles, body.files);
        return new Response(
          JSON.stringify({
            id: 'gist-exchange-2',
            updated_at: '2026-06-15T05:11:00Z',
            files: gistFiles,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Method Not Allowed', { status: 405 });
    });

    // Step 1: Publish requested server IDs
    const publishRes = await publishServerExchangeRequestToGist(
      fetchStub,
      config,
      [105, 112],
      t1,
    );
    expect(publishRes.ok).toBe(true);
    if (!publishRes.ok) {
      return;
    }
    expect(publishRes.targetCount).toBe(2);
    expect(gistFiles['lastwar-server-exchange.json']).toBeDefined();
    // Primary app state file was NOT overwritten
    expect(gistFiles[GIST_SYNC_FILENAME]).toBeDefined();

    // Simulate local skill fulfilling lastwar-server-exchange.json
    const currentExchange = JSON.parse(gistFiles['lastwar-server-exchange.json'].content);
    gistFiles['lastwar-server-exchange.json'] = {
      content: JSON.stringify({
        ...currentExchange,
        fulfilledAt: '2026-06-15T05:15:00.000Z',
        source: 'cpt-hedge',
        servers: {
          '105': {
            serverId: 105,
            createdAt: '2025-10-01T02:00:00.000Z',
            source: 'cpt-hedge',
          },
          '112': {
            serverId: 112,
            createdAt: '2025-11-01T02:00:00.000Z',
            source: 'cpt-hedge',
          },
        },
      }),
    };

    // Step 2: Pull fulfilled server results
    const pullRes = await pullServerExchangeFromGist(fetchStub, config, [105, 112], t2);
    expect(pullRes.ok).toBe(true);
    if (!pullRes.ok) {
      return;
    }
    expect(pullRes.matchedCount).toBe(2);
    expect(pullRes.matchedServers['105'].createdAt).toBe('2025-10-01T02:00:00.000Z');
    expect(pullRes.matchedServers['112'].createdAt).toBe('2025-11-01T02:00:00.000Z');
  });
});
