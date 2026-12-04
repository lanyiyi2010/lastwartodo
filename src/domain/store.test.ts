import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../test/environment';
import {
  STORAGE_KEY,
  addLimitedTimeTask,
  addRecurringTask,
  adjustCounterTask,
  calculateDailyProgress,
  calculateHistorySummary,
  completeAllCounterTask,
  createProfile,
  deleteProfile,
  deleteRecurringTask,
  getActiveProfile,
  getTaskCounterValue,
  isTaskCompleted,
  loadState,
  partitionProfileTasks,
  purgeAllArchivedLimitedTasks,
  purgeArchivedLimitedTask,
  reconcileGameDay,
  reorderProfileTask,
  restoreLimitedTimeTask,
  saveState,
  switchActiveProfile,
  toggleTaskCompletion,
  toggleTaskPaused,
  updateLimitedTimeTask,
  updateProfile,
  updateProfilePreferences,
  updateRecurringTask,
  updateSettings,
} from './store';

describe('AppState Store — Default Profile, Recurring Tasks, Persistence & Rollover', () => {
  it('initializes a default Profile anchored to the current UTC-2 Game Day when storage is empty', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T01:30:00.000Z'); // 23:30 Server Time -> 2026-06-14

    const state = loadState(storage, now);
    const activeProfile = getActiveProfile(state);

    expect(state.settings.theme).toBe('dark');
    expect(state.settings.resetOffsetMinutes).toBe(0);
    expect(state.profiles).toHaveLength(1);
    expect(activeProfile.dailyState.gameDay).toBe('2026-06-14');
    expect(activeProfile.tasks).toEqual([]);
    expect(activeProfile.avatar).toEqual({ kind: 'preset', presetId: 'commander' });
    expect(activeProfile.preferences.autoSinkCompleted).toBe(false);
  });

  it('adds, edits, toggles, deletes daily Recurring Tasks and persists across reloads', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z'); // Game Day 2026-06-15

    let state = loadState(storage, now);
    state = addRecurringTask(state, { title: 'Secret Tasks', notes: '优先刷金' }, now);
    state = addRecurringTask(state, { title: 'Truck Dispatch' }, now);

    const firstTaskId = getActiveProfile(state).tasks[0].id;
    state = updateRecurringTask(
      state,
      firstTaskId,
      { title: 'Secret Tasks 5/5', notes: '全金任务' },
      now,
    );
    state = toggleTaskCompletion(state, firstTaskId, now);
    saveState(storage, state);

    const reloaded = loadState(storage, now);
    const profile = getActiveProfile(reloaded);

    expect(profile.tasks).toHaveLength(2);
    expect(profile.tasks[0].title).toBe('Secret Tasks 5/5');
    expect(profile.tasks[0].notes).toBe('全金任务');
    expect(profile.dailyState.completedTaskIds[firstTaskId]).toBe(true);
    expect(calculateDailyProgress(profile)).toEqual({
      completed: 1,
      total: 2,
      percentage: 50,
    });

    const afterDelete = deleteRecurringTask(reloaded, firstTaskId, now);
    expect(getActiveProfile(afterDelete).tasks).toHaveLength(1);
    expect(getActiveProfile(afterDelete).dailyState.completedTaskIds[firstTaskId]).toBeUndefined();
    expect(calculateDailyProgress(getActiveProfile(afterDelete))).toEqual({
      completed: 0,
      total: 1,
      percentage: 0,
    });
  });

  it('computes equal-weight daily progress accurately and handles empty lists', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');

    let state = loadState(storage, now);
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 0,
      total: 0,
      percentage: 0,
    });

    state = addRecurringTask(state, { title: 'Task A' }, now);
    state = addRecurringTask(state, { title: 'Task B' }, now);
    state = addRecurringTask(state, { title: 'Task C' }, now);

    const tasks = getActiveProfile(state).tasks;
    state = toggleTaskCompletion(state, tasks[0].id, now);
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 1,
      total: 3,
      percentage: 33,
    });

    state = toggleTaskCompletion(state, tasks[1].id, now);
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 2,
      total: 3,
      percentage: 67,
    });

    state = toggleTaskCompletion(state, tasks[2].id, now);
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 3,
      total: 3,
      percentage: 100,
    });
  });

  it('resets daily completion and counter counts across all Profiles when crossing into a new UTC-2 Game Day', () => {
    const storage = createMemoryStorage();
    const beforeReset = new Date('2026-06-15T01:59:00.000Z'); // Game Day 2026-06-14
    const afterReset = new Date('2026-06-15T02:00:00.000Z'); // Game Day 2026-06-15

    let state = loadState(storage, beforeReset);
    state = addRecurringTask(
      state,
      {
        title: 'Secret Tasks',
        completionMode: { type: 'counter', targetCount: 5 },
      },
      beforeReset,
    );
    const mainTaskId = getActiveProfile(state).tasks[0].id;
    state = completeAllCounterTask(state, mainTaskId, beforeReset);

    state = createProfile(
      state,
      {
        name: '小号农田',
        homeServerId: 108,
        avatar: { kind: 'preset', presetId: 'tank' },
      },
      beforeReset,
    );
    state = addRecurringTask(state, { title: 'Plunder Resources' }, beforeReset);
    const altTaskId = getActiveProfile(state).tasks[0].id;
    state = toggleTaskCompletion(state, altTaskId, beforeReset);

    const rolled = reconcileGameDay(state, afterReset);

    for (const profile of rolled.profiles) {
      expect(profile.dailyState.gameDay).toBe('2026-06-15');
      expect(profile.dailyState.completedTaskIds).toEqual({});
      expect(profile.dailyState.taskCounts).toEqual({});
      expect(profile.tasks).toHaveLength(1);
      expect(calculateDailyProgress(profile)).toEqual({
        completed: 0,
        total: 1,
        percentage: 0,
      });
    }
  });

  it('reconciles Game Day immediately when resetOffsetMinutes shifts the boundary', () => {
    const storage = createMemoryStorage();
    // 00:30 Server Time on 2026-06-15 -> standard offset 0 is 2026-06-15; offset +60 is 2026-06-14
    const now = new Date('2026-06-15T02:30:00.000Z');

    let state = loadState(storage, now);
    expect(getActiveProfile(state).dailyState.gameDay).toBe('2026-06-15');

    state = updateSettings(state, { resetOffsetMinutes: 60 }, now);
    expect(state.settings.resetOffsetMinutes).toBe(60);
    expect(getActiveProfile(state).dailyState.gameDay).toBe('2026-06-14');
  });

  it('recovers safely to a clean default state if storage contains corrupted JSON', () => {
    const storage = createMemoryStorage({ [STORAGE_KEY]: '{not valid json' });
    const now = new Date('2026-06-15T05:00:00.000Z');

    const state = loadState(storage, now);
    expect(state.profiles).toHaveLength(1);
    expect(getActiveProfile(state).dailyState.gameDay).toBe('2026-06-15');
  });
});

describe('AppState Store — Counter Tasks, Recurrence Filtering, Pause & Global Cycle Anchor', () => {
  it('tracks Counter Tasks with -1, +1, and one-click Complete All / undo, counting complete once current >= target', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');

    let state = loadState(storage, now);
    state = addRecurringTask(
      state,
      {
        title: 'Secret Tasks',
        completionMode: { type: 'counter', targetCount: 5 },
      },
      now,
    );
    state = addRecurringTask(state, { title: 'Radar Tasks' }, now);

    const counterTask = getActiveProfile(state).tasks[0];
    expect(getTaskCounterValue(counterTask, getActiveProfile(state).dailyState)).toBe(0);

    // Decrement at 0 stays at 0
    state = adjustCounterTask(state, counterTask.id, -1, now);
    expect(getTaskCounterValue(counterTask, getActiveProfile(state).dailyState)).toBe(0);

    // Increment to 4 -> still incomplete in daily progress bar
    state = adjustCounterTask(state, counterTask.id, 1, now);
    state = adjustCounterTask(state, counterTask.id, 1, now);
    state = adjustCounterTask(state, counterTask.id, 1, now);
    state = adjustCounterTask(state, counterTask.id, 1, now);
    expect(getTaskCounterValue(counterTask, getActiveProfile(state).dailyState)).toBe(4);
    expect(isTaskCompleted(counterTask, getActiveProfile(state).dailyState)).toBe(false);
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 0,
      total: 2,
      percentage: 0,
    });

    // One-click Complete All -> immediately reaches target (5/5) and counts as 50% (1/2)
    state = completeAllCounterTask(state, counterTask.id, now);
    expect(getTaskCounterValue(counterTask, getActiveProfile(state).dailyState)).toBe(5);
    expect(isTaskCompleted(counterTask, getActiveProfile(state).dailyState)).toBe(true);
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 1,
      total: 2,
      percentage: 50,
    });

    // Decrement from full drops back to 4/5 -> incomplete again
    state = adjustCounterTask(state, counterTask.id, -1, now);
    expect(getTaskCounterValue(counterTask, getActiveProfile(state).dailyState)).toBe(4);
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 0,
      total: 2,
      percentage: 0,
    });

    // Complete All then click Complete All again -> undoes back to 0/5
    state = completeAllCounterTask(state, counterTask.id, now);
    expect(getTaskCounterValue(counterTask, getActiveProfile(state).dailyState)).toBe(5);
    state = completeAllCounterTask(state, counterTask.id, now);
    expect(getTaskCounterValue(counterTask, getActiveProfile(state).dailyState)).toBe(0);
  });

  it('excludes paused tasks and non-scheduled tasks from today progress and updates dynamically when anchor week changes', () => {
    const storage = createMemoryStorage();
    // Monday 2026-06-15 Game Day
    const now = new Date('2026-06-15T05:00:00.000Z');

    let state = loadState(storage, now);
    state = updateSettings(state, { cycleAnchorWeekStart: '2026-06-15' }, now); // Week 1 = 2026-06-15

    state = addRecurringTask(state, { title: 'Daily Routine' }, now);
    state = addRecurringTask(
      state,
      {
        title: 'Storm Arena',
        recurrence: { type: 'weekOfCycle', cycleWeeks: 3, activeWeeks: [1] },
      },
      now,
    );
    state = addRecurringTask(
      state,
      {
        title: '3v3 Brawl',
        recurrence: { type: 'weekOfCycle', cycleWeeks: 3, activeWeeks: [2, 3] },
      },
      now,
    );
    state = addRecurringTask(
      state,
      {
        title: 'Future Event',
        effectiveRange: { startGameDay: '2026-06-20' },
      },
      now,
    );

    const profileWeek1 = getActiveProfile(state);
    const partitionedW1 = partitionProfileTasks(profileWeek1, {
      gameDay: '2026-06-15',
      cycleAnchorWeekStart: state.settings.cycleAnchorWeekStart,
    });
    expect(partitionedW1.activeToday.map((t) => t.title)).toEqual([
      'Daily Routine',
      'Storm Arena',
    ]);
    expect(partitionedW1.notScheduledToday.map((t) => t.title)).toEqual([
      '3v3 Brawl',
      'Future Event',
    ]);

    // Pause Storm Arena -> excluded from activeToday & progress denominator
    const stormArenaId = profileWeek1.tasks[1].id;
    state = toggleTaskPaused(state, stormArenaId, now);
    expect(
      calculateDailyProgress(getActiveProfile(state), {
        gameDay: '2026-06-15',
        cycleAnchorWeekStart: state.settings.cycleAnchorWeekStart,
      }),
    ).toEqual({ completed: 0, total: 1, percentage: 0 });

    // Shift global anchor back 1 week so 2026-06-15 becomes Week 2 -> 3v3 Brawl activates!
    state = updateSettings(state, { cycleAnchorWeekStart: '2026-06-08' }, now);
    const partitionedW2 = partitionProfileTasks(getActiveProfile(state), {
      gameDay: '2026-06-15',
      cycleAnchorWeekStart: state.settings.cycleAnchorWeekStart,
    });
    expect(partitionedW2.activeToday.map((t) => t.title)).toEqual([
      'Daily Routine',
      '3v3 Brawl',
    ]);
    expect(partitionedW2.paused.map((t) => t.title)).toEqual(['Storm Arena']);
  });
});

describe('AppState Store — Multi-Profile Lifecycle & Workspace Isolation', () => {
  it('creates, switches, edits, and isolates tasks, completion states, and preferences per Profile', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');

    let state = loadState(storage, now);
    const mainProfileId = getActiveProfile(state).id;

    // Configure Main Profile
    state = updateProfile(
      state,
      mainProfileId,
      {
        name: '一服主号',
        homeServerId: 105,
        avatar: { kind: 'url', url: 'https://example.com/main.png' },
      },
      now,
    );
    state = addRecurringTask(state, { title: 'Secret Tasks' }, now);
    state = addRecurringTask(state, { title: 'Code Boss' }, now);
    state = toggleTaskCompletion(state, getActiveProfile(state).tasks[0].id, now);
    state = updateProfilePreferences(state, { autoSinkCompleted: true }, now);

    // Create Alt Profile (auto-activates)
    state = createProfile(
      state,
      {
        name: '农田小号',
        homeServerId: 108,
        avatar: { kind: 'preset', presetId: 'aircraft' },
      },
      now,
    );
    const altProfileId = getActiveProfile(state).id;
    expect(altProfileId).not.toBe(mainProfileId);
    expect(getActiveProfile(state).tasks).toEqual([]);
    expect(getActiveProfile(state).preferences.autoSinkCompleted).toBe(false);

    // Add isolated task on Alt Profile and complete it
    state = addRecurringTask(state, { title: 'Truck Dispatch' }, now);
    state = toggleTaskCompletion(state, getActiveProfile(state).tasks[0].id, now);
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 1,
      total: 1,
      percentage: 100,
    });

    // Switch back to Main Profile and verify zero state leakage
    state = switchActiveProfile(state, mainProfileId, now);
    const mainProfile = getActiveProfile(state);
    expect(mainProfile.name).toBe('一服主号');
    expect(mainProfile.homeServerId).toBe(105);
    expect(mainProfile.tasks.map((t) => t.title)).toEqual(['Secret Tasks', 'Code Boss']);
    expect(calculateDailyProgress(mainProfile)).toEqual({
      completed: 1,
      total: 2,
      percentage: 50,
    });
    expect(mainProfile.preferences.autoSinkCompleted).toBe(true);

    // Clear homeServerId via edit and persist across reload
    state = updateProfile(
      state,
      mainProfileId,
      {
        name: '一服主号 (S1)',
        homeServerId: undefined,
        avatar: { kind: 'preset', presetId: 'crown' },
      },
      now,
    );
    saveState(storage, state);

    const reloaded = loadState(storage, now);
    expect(reloaded.profiles).toHaveLength(2);
    expect(getActiveProfile(reloaded).name).toBe('一服主号 (S1)');
    expect(getActiveProfile(reloaded).homeServerId).toBeUndefined();
    expect(getActiveProfile(reloaded).avatar).toEqual({ kind: 'preset', presetId: 'crown' });
    expect(reloaded.profiles.find((p) => p.id === altProfileId)?.homeServerId).toBe(108);
  });

  it('prevents deleting the last remaining Profile and falls back gracefully when deleting the active Profile', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');

    let state = loadState(storage, now);
    const firstId = state.profiles[0].id;

    // Cannot delete the sole remaining Profile
    const blockedDelete = deleteProfile(state, firstId, now);
    expect(blockedDelete.profiles).toHaveLength(1);
    expect(blockedDelete.activeProfileId).toBe(firstId);

    // Add second and third Profiles
    state = createProfile(
      state,
      { name: '二号战区', homeServerId: 201, avatar: { kind: 'preset', presetId: 'tank' } },
      now,
    );
    const secondId = getActiveProfile(state).id;

    state = createProfile(
      state,
      { name: '三号侦察', homeServerId: 305, avatar: { kind: 'preset', presetId: 'radar' } },
      now,
    );
    const thirdId = getActiveProfile(state).id;
    expect(state.activeProfileId).toBe(thirdId);

    // Delete non-active Profile -> activeProfileId stays unchanged
    state = deleteProfile(state, secondId, now);
    expect(state.profiles.map((p) => p.id)).toEqual([firstId, thirdId]);
    expect(state.activeProfileId).toBe(thirdId);

    // Delete active Profile -> falls back cleanly to remaining Profile
    state = deleteProfile(state, thirdId, now);
    expect(state.profiles.map((p) => p.id)).toEqual([firstId]);
    expect(state.activeProfileId).toBe(firstId);
  });

  it('hydrates legacy stored Profiles and tasks missing new Issue 03 fields with safe defaults', () => {
    const legacyPayload = {
      schemaVersion: 1,
      updatedAt: '2026-06-15T05:00:00.000Z',
      activeProfileId: 'profile-legacy',
      settings: { theme: 'dark', resetOffsetMinutes: 0 },
      profiles: [
        {
          id: 'profile-legacy',
          name: '老版本角色',
          tasks: [
            {
              id: 'task-legacy-1',
              kind: 'recurring',
              title: 'Secret Tasks',
              recurrence: { type: 'daily' },
              paused: false,
              order: 0,
              createdAt: '2026-06-15T05:00:00.000Z',
              updatedAt: '2026-06-15T05:00:00.000Z',
            },
          ],
          dailyState: { gameDay: '2026-06-15', completedTaskIds: {} },
          updatedAt: '2026-06-15T05:00:00.000Z',
        },
      ],
    };

    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify(legacyPayload),
    });
    const state = loadState(storage, new Date('2026-06-15T05:00:00.000Z'));
    const profile = getActiveProfile(state);

    expect(state.settings.cycleAnchorWeekStart).toBe('2026-01-05');
    expect(profile.name).toBe('老版本角色');
    expect(profile.homeServerId).toBeUndefined();
    expect(profile.avatar).toEqual({ kind: 'preset', presetId: 'commander' });
    expect(profile.preferences).toEqual({
      autoSinkCompleted: false,
      collapsedPanels: {},
    });
    expect(profile.dailyState.taskCounts).toEqual({});
    expect(profile.history).toEqual([]);
    expect(profile.tasks[0].category).toBe('daily');
    expect(profile.tasks[0].completionMode).toEqual({ type: 'checkbox' });
    expect(profile.tasks[0].icon).toEqual({ kind: 'tactical', badgeId: 'secret-task' });
  });
});

describe('AppState Store — Limited-Time Event Tasks, Pinning, Auto-Archiving & Progress', () => {
  it('creates, edits, pins Limited-Time Event Tasks above Recurring Tasks, includes them in daily progress, and auto-archives on completion', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z'); // Game Day 2026-06-15
    const deadline = '2026-06-17T02:00:00.000Z';

    let state = loadState(storage, now);
    // Add Recurring Task FIRST, then Limited-Time Event Tasks
    state = addRecurringTask(state, { title: 'Secret Tasks' }, now);
    state = addLimitedTimeTask(
      state,
      {
        title: 'Festival Exchange',
        notes: '兑换金碎',
        category: 'event',
        deadlineAt: deadline,
      },
      now,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: 'Boss Rally Sprint',
        category: 'combat',
        completionMode: { type: 'counter', targetCount: 3 },
        deadlineAt: deadline,
      },
      now,
    );

    const profile = getActiveProfile(state);
    const partitioned = partitionProfileTasks(profile, { gameDay: '2026-06-15', now });
    // Limited-Time Event Tasks are pinned ABOVE Recurring Tasks regardless of creation order
    expect(partitioned.activeLimited.map((t) => t.title)).toEqual([
      'Festival Exchange',
      'Boss Rally Sprint',
    ]);
    expect(partitioned.activeRecurring.map((t) => t.title)).toEqual(['Secret Tasks']);
    expect(partitioned.activeToday.map((t) => t.title)).toEqual([
      'Festival Exchange',
      'Boss Rally Sprint',
      'Secret Tasks',
    ]);
    expect(partitioned.archivedLimited).toEqual([]);

    // Equal-weight daily progress includes all 3 active tasks (0 / 3 = 0%)
    expect(calculateDailyProgress(profile, { gameDay: '2026-06-15', now })).toEqual({
      completed: 0,
      total: 3,
      percentage: 0,
    });

    // Edit the checkbox limited-time task
    const festivalId = partitioned.activeLimited[0].id;
    const sprintId = partitioned.activeLimited[1].id;
    state = updateLimitedTimeTask(
      state,
      festivalId,
      {
        title: 'Festival Final Exchange',
        notes: '最后一天清空商店',
        deadlineAt: '2026-06-18T02:00:00.000Z',
      },
      now,
    );
    expect(
      getActiveProfile(state).tasks.find((t) => t.id === festivalId)?.title,
    ).toBe('Festival Final Exchange');

    // Complete checkbox limited-time task -> stays in activeLimited for today (Completed group), counts 1 / 3 (33%) today
    state = toggleTaskCompletion(state, festivalId, now);
    const afterCompleteOne = getActiveProfile(state);
    const p1 = partitionProfileTasks(afterCompleteOne, { gameDay: '2026-06-15', now });
    expect(p1.activeLimited.map((t) => t.title)).toEqual([
      'Festival Final Exchange',
      'Boss Rally Sprint',
    ]);
    expect(p1.archivedLimited).toHaveLength(0);
    expect(
      isTaskCompleted(
        p1.activeLimited.find((t) => t.id === festivalId)!,
        afterCompleteOne.dailyState,
      ),
    ).toBe(true);
    expect(calculateDailyProgress(afterCompleteOne, { gameDay: '2026-06-15', now })).toEqual({
      completed: 1,
      total: 3,
      percentage: 33,
    });

    // Increment counter limited-time task: +1 -> 1/3, +1 -> 2/3, -1 -> 1/3 (still pending)
    state = adjustCounterTask(state, sprintId, 1, now);
    state = adjustCounterTask(state, sprintId, 1, now);
    state = adjustCounterTask(state, sprintId, -1, now);
    const sprintTaskMid = getActiveProfile(state).tasks.find((t) => t.id === sprintId)!;
    expect(getTaskCounterValue(sprintTaskMid, getActiveProfile(state).dailyState)).toBe(1);
    expect(isTaskCompleted(sprintTaskMid, getActiveProfile(state).dailyState)).toBe(false);

    // Checkbox / Complete All on Counter Limited-Time Task -> reaches 3/3 and stays in today's activeLimited as completed
    state = completeAllCounterTask(state, sprintId, now);
    const afterCompleteTwo = getActiveProfile(state);
    const p2 = partitionProfileTasks(afterCompleteTwo, { gameDay: '2026-06-15', now });
    expect(p2.activeLimited).toHaveLength(2);
    expect(p2.activeLimited.every((t) => isTaskCompleted(t, afterCompleteTwo.dailyState))).toBe(true);
    expect(p2.archivedLimited).toHaveLength(0);
    expect(calculateDailyProgress(afterCompleteTwo, { gameDay: '2026-06-15', now })).toEqual({
      completed: 2,
      total: 3,
      percentage: 67,
    });

    // Persist and reload cleanly on same day
    saveState(storage, state);
    const reloaded = loadState(storage, now);
    const reloadedPartition = partitionProfileTasks(getActiveProfile(reloaded), {
      gameDay: '2026-06-15',
      now,
    });
    expect(reloadedPartition.activeLimited).toHaveLength(2);
    expect(reloadedPartition.archivedLimited).toHaveLength(0);
    expect(calculateDailyProgress(getActiveProfile(reloaded), { gameDay: '2026-06-15', now })).toEqual({
      completed: 2,
      total: 3,
      percentage: 67,
    });

    // Next Game Day rollover -> both prior-day completed Limited-Time Event Tasks auto-archive cleanly
    const nextGameDayNow = new Date('2026-06-16T03:00:00.000Z');
    const rolledOver = reconcileGameDay(reloaded, nextGameDayNow);
    const rolledPartition = partitionProfileTasks(getActiveProfile(rolledOver), {
      gameDay: '2026-06-16',
      now: nextGameDayNow,
    });
    expect(rolledPartition.activeLimited).toEqual([]);
    expect(rolledPartition.archivedLimited).toHaveLength(2);
    expect(rolledPartition.archivedLimited.every((t) => t.archiveReason === 'completed')).toBe(true);
  });

  it('auto-archives expired Limited-Time Event Tasks on reconcile, allows restoring only unexpired tasks, and supports single + bulk purge', () => {
    const storage = createMemoryStorage();
    const start = new Date('2026-06-15T10:00:00.000Z'); // Game Day 2026-06-15
    const shortDeadline = '2026-06-15T12:00:00.000Z';
    const longDeadline = '2026-06-17T12:00:00.000Z';

    let state = loadState(storage, start);
    state = addRecurringTask(state, { title: 'Daily Check' }, start);
    state = addLimitedTimeTask(
      state,
      {
        title: 'Flash Boss',
        deadlineAt: shortDeadline,
      },
      start,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: 'Holiday Pack',
        completionMode: { type: 'counter', targetCount: 4 },
        deadlineAt: longDeadline,
      },
      start,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: 'Long Event Still Active',
        deadlineAt: longDeadline,
      },
      start,
    );

    const initialLimited = partitionProfileTasks(getActiveProfile(state), {
      gameDay: '2026-06-15',
      now: start,
    }).activeLimited;
    const flashId = initialLimited[0].id;
    const holidayId = initialLimited[1].id;
    const stillActiveId = initialLimited[2].id;

    // Complete Holiday Pack early (unexpired) -> archived as completed
    state = completeAllCounterTask(state, holidayId, start);
    expect(calculateDailyProgress(getActiveProfile(state), { gameDay: '2026-06-15', now: start })).toEqual({
      completed: 1,
      total: 4,
      percentage: 25,
    });

    // Advance time past Flash Boss deadline (12:00:00Z) -> Flash Boss auto-archives as expired;
    // same-day completed Holiday Pack stays in activeLimited (completed group) until next Game Day rollover
    const afterExpiry = new Date('2026-06-15T12:00:00.000Z');
    state = reconcileGameDay(state, afterExpiry);

    const afterExpiryPartition = partitionProfileTasks(getActiveProfile(state), {
      gameDay: '2026-06-15',
      now: afterExpiry,
    });
    expect(afterExpiryPartition.activeLimited.map((t) => t.id)).toEqual([holidayId, stillActiveId]);
    expect(afterExpiryPartition.archivedLimited).toHaveLength(1);
    const archivedFlash = afterExpiryPartition.archivedLimited.find((t) => t.id === flashId);
    expect(archivedFlash?.archiveReason).toBe('expired');
    expect(archivedFlash?.archivedAt).toBe(afterExpiry.toISOString());

    // Expired uncompleted task drops out of active denominator -> 1 completed (Holiday) / 3 total (Holiday + StillActive + DailyCheck) = 33%
    expect(
      calculateDailyProgress(getActiveProfile(state), {
        gameDay: '2026-06-15',
        now: afterExpiry,
      }),
    ).toEqual({
      completed: 1,
      total: 3,
      percentage: 33,
    });

    // Attempting to restore EXPIRED task fails safely (remains archived)
    state = restoreLimitedTimeTask(state, flashId, afterExpiry);
    expect(
      partitionProfileTasks(getActiveProfile(state), {
        gameDay: '2026-06-15',
        now: afterExpiry,
      }).activeLimited.map((t) => t.id),
    ).toEqual([holidayId, stillActiveId]);

    // Unchecking / restoring UNEXPIRED completed task succeeds, resets counter to 0, moves back to uncompleted activeLimited
    state = restoreLimitedTimeTask(state, holidayId, afterExpiry);
    const restoredPartition = partitionProfileTasks(getActiveProfile(state), {
      gameDay: '2026-06-15',
      now: afterExpiry,
    });
    expect(restoredPartition.activeLimited.map((t) => t.id)).toEqual([holidayId, stillActiveId]);
    const restoredHoliday = restoredPartition.activeLimited.find((t) => t.id === holidayId)!;
    expect(restoredHoliday.counterValue).toBe(0);
    expect(restoredHoliday.archivedAt).toBeUndefined();
    expect(restoredHoliday.completedAt).toBeUndefined();
    expect(
      calculateDailyProgress(getActiveProfile(state), {
        gameDay: '2026-06-15',
        now: afterExpiry,
      }),
    ).toEqual({
      completed: 0,
      total: 3,
      percentage: 0,
    });

    // Re-complete Holiday Pack and roll over to next Game Day so both Flash (expired) & Holiday (completed prior day) are archived
    state = completeAllCounterTask(state, holidayId, afterExpiry);
    const nextDay = new Date('2026-06-16T03:00:00.000Z');
    state = reconcileGameDay(state, nextDay);
    state = purgeArchivedLimitedTask(state, flashId, nextDay);
    expect(
      partitionProfileTasks(getActiveProfile(state), {
        gameDay: '2026-06-16',
        now: nextDay,
      }).archivedLimited.map((t) => t.id),
    ).toEqual([holidayId]);

    // Bulk purge clears remaining archived tasks without touching active tasks
    state = purgeAllArchivedLimitedTasks(state, nextDay);
    const finalPartition = partitionProfileTasks(getActiveProfile(state), {
      gameDay: '2026-06-16',
      now: nextDay,
    });
    expect(finalPartition.archivedLimited).toEqual([]);
    expect(finalPartition.activeLimited.map((t) => t.id)).toEqual([stillActiveId]);
    expect(finalPartition.activeRecurring).toHaveLength(1);
  });

  it('reorders tasks manually within each task kind, preserves limited-above-recurring pinning, and persists per Profile', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');
    const deadline = '2026-06-17T05:00:00.000Z';

    let state = loadState(storage, now);
    state = addRecurringTask(state, { title: 'Task A' }, now);
    state = addRecurringTask(state, { title: 'Task B' }, now);
    state = addRecurringTask(state, { title: 'Task C' }, now);
    state = addLimitedTimeTask(state, { title: 'Limited 1', deadlineAt: deadline }, now);
    state = addLimitedTimeTask(state, { title: 'Limited 2', deadlineAt: deadline }, now);

    const before = partitionProfileTasks(getActiveProfile(state), {
      gameDay: '2026-06-15',
      now,
    });
    const [rA, rB, rC] = before.activeRecurring;
    const [l1, l2] = before.activeLimited;

    // Move Task C before Task A -> [Task C, Task A, Task B]
    state = reorderProfileTask(state, rC.id, rA.id, now);
    expect(
      partitionProfileTasks(getActiveProfile(state), { gameDay: '2026-06-15', now })
        .activeRecurring.map((t) => t.title),
    ).toEqual(['Task C', 'Task A', 'Task B']);

    // Move Task C after Task B -> [Task A, Task B, Task C]
    state = reorderProfileTask(state, rC.id, rB.id, now);
    expect(
      partitionProfileTasks(getActiveProfile(state), { gameDay: '2026-06-15', now })
        .activeRecurring.map((t) => t.title),
    ).toEqual(['Task A', 'Task B', 'Task C']);

    // Move Task B before Task A -> [Task B, Task A, Task C]
    state = reorderProfileTask(state, rB.id, rA.id, now);

    // Swap Limited 2 before Limited 1 -> [Limited 2, Limited 1]
    state = reorderProfileTask(state, l2.id, l1.id, now);

    // Attempting cross-kind reorder (Recurring onto Limited) is ignored cleanly
    const afterCrossAttempt = reorderProfileTask(state, rA.id, l2.id, now);
    expect(
      partitionProfileTasks(getActiveProfile(afterCrossAttempt), {
        gameDay: '2026-06-15',
        now,
      }).activeToday.map((t) => t.title),
    ).toEqual(['Limited 2', 'Limited 1', 'Task B', 'Task A', 'Task C']);

    // Persist and verify reload preserves exact manual order
    saveState(storage, afterCrossAttempt);
    const reloaded = loadState(storage, now);
    expect(
      partitionProfileTasks(getActiveProfile(reloaded), {
        gameDay: '2026-06-15',
        now,
      }).activeToday.map((t) => t.title),
    ).toEqual(['Limited 2', 'Limited 1', 'Task B', 'Task A', 'Task C']);
  });
});

describe('AppState Store — Rolling 7-Day History Rollover & Streak Summary', () => {
  it('records prior Game Day completion summary on rollover without resetting active Limited-Time Event Task progress, and prunes to 7 most recent days', () => {
    const storage = createMemoryStorage();
    const day1 = new Date('2026-06-15T10:00:00.000Z'); // Game Day 2026-06-15

    let state = loadState(storage, day1);
    state = addRecurringTask(state, { title: 'Daily Alpha' }, day1);
    state = addRecurringTask(state, { title: 'Daily Beta' }, day1);
    state = addLimitedTimeTask(
      state,
      {
        title: 'Multi-Day Festival',
        completionMode: { type: 'counter', targetCount: 10 },
        deadlineAt: '2026-06-25T10:00:00.000Z',
      },
      day1,
    );

    const [rAlpha, rBeta] = getActiveProfile(state).tasks.filter(
      (t) => t.kind === 'recurring',
    );
    const limitedTask = getActiveProfile(state).tasks.find(
      (t) => t.kind === 'limited',
    )!;

    // Day 1 (2026-06-15): complete 1 of 2 recurring + increment limited to 3/10 -> 1 / 3 (33%)
    state = toggleTaskCompletion(state, rAlpha.id, day1);
    state = adjustCounterTask(state, limitedTask.id, 1, day1);
    state = adjustCounterTask(state, limitedTask.id, 1, day1);
    state = adjustCounterTask(state, limitedTask.id, 1, day1);

    // Roll over to Day 2 (2026-06-16)
    const day2 = new Date('2026-06-16T05:00:00.000Z');
    state = reconcileGameDay(state, day2);

    const profileDay2 = getActiveProfile(state);
    expect(profileDay2.dailyState.gameDay).toBe('2026-06-16');
    expect(profileDay2.dailyState.completedTaskIds).toEqual({});
    expect(profileDay2.history).toEqual([
      { gameDay: '2026-06-15', completed: 1, total: 3, percentage: 33 },
    ]);

    // Active Limited-Time Event Task counter progress MUST NOT be reset on Game Day rollover!
    const limitedOnDay2 = profileDay2.tasks.find((t) => t.id === limitedTask.id)!;
    expect(getTaskCounterValue(limitedOnDay2, profileDay2.dailyState)).toBe(3);

    // Complete all remaining days across 8 more rollovers (total 9 recorded rollovers -> pruned to 7 most recent)
    // First finish the limited task on Day 2 so Days 2..9 have clean 2 recurring tasks
    state = completeAllCounterTask(state, limitedTask.id, day2);
    state = toggleTaskCompletion(state, rAlpha.id, day2);
    state = toggleTaskCompletion(state, rBeta.id, day2); // Day 2 = 3/3 = 100%

    for (let offset = 3; offset <= 10; offset++) {
      const dayIso = `2026-06-${String(14 + offset).padStart(2, '0')}T05:00:00.000Z`;
      const currentDay = new Date(dayIso);
      state = reconcileGameDay(state, currentDay);
      // Complete both recurring tasks on days 3..9 (so each records 2/2 = 100%)
      if (offset < 10) {
        state = toggleTaskCompletion(state, rAlpha.id, currentDay);
        state = toggleTaskCompletion(state, rBeta.id, currentDay);
      }
    }

    // Current Game Day is 2026-06-24; history has 9 prior days (06-15..06-23) pruned to last 7 (06-17..06-23)
    const finalProfile = getActiveProfile(state);
    expect(finalProfile.dailyState.gameDay).toBe('2026-06-24');
    expect(finalProfile.history).toHaveLength(7);
    expect(finalProfile.history.map((h) => h.gameDay)).toEqual([
      '2026-06-17',
      '2026-06-18',
      '2026-06-19',
      '2026-06-20',
      '2026-06-21',
      '2026-06-22',
      '2026-06-23',
    ]);
    expect(finalProfile.history.every((h) => h.percentage === 100 && h.completed === 2 && h.total === 2)).toBe(true);

    // 7-day history chart MUST display strictly 7 bars (6 prior days + today), never 8
    const sevenBarSummary = calculateHistorySummary(finalProfile, {
      gameDay: '2026-06-24',
      now: new Date('2026-06-24T05:00:00.000Z'),
    });
    expect(sevenBarSummary.days).toHaveLength(7);
    expect(sevenBarSummary.days.map((d) => d.gameDay)).toEqual([
      '2026-06-18',
      '2026-06-19',
      '2026-06-20',
      '2026-06-21',
      '2026-06-22',
      '2026-06-23',
      '2026-06-24',
    ]);
    expect(sevenBarSummary.days[6].isToday).toBe(true);

    // Shifting resetOffsetMinutes backward does NOT record future day into history
    const backShifted = updateSettings(
      state,
      { resetOffsetMinutes: 360 }, // 03:00 Server Time - 6h -> 2026-06-23
      new Date('2026-06-24T05:00:00.000Z'),
    );
    expect(getActiveProfile(backShifted).history.some((h) => h.gameDay === '2026-06-24')).toBe(false);
  });

  it('computes active completion streak, perfect days, average percentage, and chart bars accurately', () => {
    const storage = createMemoryStorage();
    const day1 = new Date('2026-06-15T05:00:00.000Z');

    let state = loadState(storage, day1);
    state = addRecurringTask(state, { title: 'Task 1' }, day1);
    state = addRecurringTask(state, { title: 'Task 2' }, day1);
    const [t1, t2] = getActiveProfile(state).tasks;

    // Day 1 (06-15): 50% (1/2)
    state = toggleTaskCompletion(state, t1.id, day1);

    // Day 2 (06-16): 100% (2/2)
    const day2 = new Date('2026-06-16T05:00:00.000Z');
    state = reconcileGameDay(state, day2);
    state = toggleTaskCompletion(state, t1.id, day2);
    state = toggleTaskCompletion(state, t2.id, day2);

    // Day 3 (06-17): 100% (2/2)
    const day3 = new Date('2026-06-17T05:00:00.000Z');
    state = reconcileGameDay(state, day3);
    state = toggleTaskCompletion(state, t1.id, day3);
    state = toggleTaskCompletion(state, t2.id, day3);

    // Day 4 (06-18): 0% so far -> yesterday's 2-day streak (06-16, 06-17) is still alive!
    const day4 = new Date('2026-06-18T05:00:00.000Z');
    state = reconcileGameDay(state, day4);

    const summaryBeforeTodayDone = calculateHistorySummary(getActiveProfile(state), {
      gameDay: '2026-06-18',
      now: day4,
    });
    expect(summaryBeforeTodayDone.currentStreak).toBe(2);
    expect(summaryBeforeTodayDone.perfectDaysCount).toBe(2);
    // Recorded history: 50%, 100%, 100% => avg = Math.round(250/3) = 83
    expect(summaryBeforeTodayDone.averagePercentage).toBe(83);
    expect(summaryBeforeTodayDone.days).toHaveLength(7);
    expect(summaryBeforeTodayDone.days[summaryBeforeTodayDone.days.length - 1]).toMatchObject({
      gameDay: '2026-06-18',
      isToday: true,
      percentage: 0,
    });

    // Complete Day 4 (06-18) -> streak becomes 3!
    state = toggleTaskCompletion(state, t1.id, day4);
    state = toggleTaskCompletion(state, t2.id, day4);
    const summaryAfterTodayDone = calculateHistorySummary(getActiveProfile(state), {
      gameDay: '2026-06-18',
      now: day4,
    });
    expect(summaryAfterTodayDone.currentStreak).toBe(3);
    expect(summaryAfterTodayDone.perfectDaysCount).toBe(3);
  });
});
