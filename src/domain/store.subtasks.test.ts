import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../test/environment';
import {
  STORAGE_KEY,
  addRecurringTask,
  adjustSubtaskCounter,
  calculateDailyProgress,
  calculateHistorySummary,
  deleteRecurringTask,
  getActiveProfile,
  getSubtaskCounterValue,
  getTaskSubtaskProgress,
  isSubtaskCompleted,
  isTaskCompleted,
  loadState,
  reconcileGameDay,
  saveState,
  toggleSubtaskCompletion,
  toggleTaskCompletion,
  toggleTaskPaused,
  updateRecurringTask,
} from './store';

describe('Recurring Task Subtasks — Domain Model, Hydration, CRUD & Pruning', () => {
  it('hydrates legacy schemaVersion: 1 recurring tasks without subtasks cleanly and omits empty subtasks on save', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');

    let legacyState = loadState(storage, now);
    legacyState = addRecurringTask(
      legacyState,
      { title: 'Legacy Flat Task', completionMode: { type: 'checkbox' } },
      now,
    );
    saveState(storage, legacyState);

    const raw = JSON.parse(storage.getItem(STORAGE_KEY)!);
    delete raw.profiles[0].tasks[0].subtasks;
    storage.setItem(STORAGE_KEY, JSON.stringify(raw));

    const hydrated = loadState(storage, now);
    const task = getActiveProfile(hydrated).tasks[0];
    expect(task.kind).toBe('recurring');
    if (task.kind === 'recurring') {
      expect(task.subtasks).toBeUndefined();
      expect('subtasks' in task).toBe(false);
    }

    // Creating with an empty subtasks array also omits subtasks
    const withEmpty = addRecurringTask(
      hydrated,
      { title: 'Empty Subtasks Task', subtasks: [] },
      now,
    );
    const secondTask = getActiveProfile(withEmpty).tasks[1];
    expect(secondTask.kind).toBe('recurring');
    if (secondTask.kind === 'recurring') {
      expect(secondTask.subtasks).toBeUndefined();
      expect('subtasks' in secondTask).toBe(false);
    }
  });

  it('creates recurring tasks with sanitized subtasks using sub_ IDs, updates/reorders them, prunes stale DailyState keys, and reverts cleanly to flat', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');

    let state = loadState(storage, now);
    state = addRecurringTask(
      state,
      {
        title: '秘密任务',
        subtasks: [
          {
            title: '  发送秘密任务  ',
            notes: '  优先金色  ',
            completionMode: { type: 'counter', targetCount: 5 },
          },
          {
            title: '   ',
            completionMode: { type: 'checkbox' },
          },
          {
            title: '协助秘密任务',
            completionMode: { type: 'checkbox' },
          },
          {
            title: '掠夺秘密任务',
            completionMode: { type: 'counter', targetCount: 1500 },
          },
        ],
      },
      now,
    );

    const created = getActiveProfile(state).tasks[0];
    expect(created.kind).toBe('recurring');
    if (created.kind !== 'recurring') {
      throw new Error('Expected recurring task');
    }

    expect(created.subtasks).toHaveLength(3);
    expect(created.subtasks?.map((s) => s.title)).toEqual([
      '发送秘密任务',
      '协助秘密任务',
      '掠夺秘密任务',
    ]);
    expect(created.subtasks?.[0].notes).toBe('优先金色');
    expect(created.subtasks?.[0].completionMode).toEqual({
      type: 'counter',
      targetCount: 5,
    });
    expect(created.subtasks?.[2].completionMode).toEqual({
      type: 'counter',
      targetCount: 999,
    });
    for (const sub of created.subtasks ?? []) {
      expect(sub.id.startsWith('sub_')).toBe(true);
    }

    // Complete all subtasks via parent toggle so DailyState has both checkbox and counter keys
    state = toggleTaskCompletion(state, created.id, now);
    const sub0Id = created.subtasks![0].id;
    const sub1Id = created.subtasks![1].id;
    const sub2Id = created.subtasks![2].id;
    expect(getActiveProfile(state).dailyState.taskCounts[sub0Id]).toBe(5);
    expect(getActiveProfile(state).dailyState.completedTaskIds[sub1Id]).toBe(true);
    expect(getActiveProfile(state).dailyState.taskCounts[sub2Id]).toBe(999);

    // Update: reorder sub2 before sub0, switch sub1 to counter, and remove sub2? Let's remove sub2 and switch sub1
    state = updateRecurringTask(
      state,
      created.id,
      {
        title: '秘密任务',
        subtasks: [
          {
            id: sub1Id,
            title: '协助秘密任务',
            completionMode: { type: 'counter', targetCount: 3 },
          },
          {
            id: sub0Id,
            title: '发送秘密任务',
            completionMode: { type: 'counter', targetCount: 5 },
          },
        ],
      },
      now,
    );

    const updated = getActiveProfile(state).tasks[0];
    if (updated.kind !== 'recurring') {
      throw new Error('Expected recurring task');
    }
    expect(updated.subtasks?.map((s) => s.id)).toEqual([sub1Id, sub0Id]);
    // sub2 pruned, sub1 mode-changed key pruned, sub0 preserved
    expect(getActiveProfile(state).dailyState.taskCounts[sub2Id]).toBeUndefined();
    expect(getActiveProfile(state).dailyState.completedTaskIds[sub1Id]).toBeUndefined();
    expect(getActiveProfile(state).dailyState.taskCounts[sub0Id]).toBe(5);

    // Revert to flat task by clearing all subtasks
    state = updateRecurringTask(
      state,
      created.id,
      {
        title: '秘密任务',
        completionMode: { type: 'counter', targetCount: 4 },
        subtasks: [],
      },
      now,
    );

    const reverted = getActiveProfile(state).tasks[0];
    if (reverted.kind !== 'recurring') {
      throw new Error('Expected recurring task');
    }
    expect(reverted.subtasks).toBeUndefined();
    expect('subtasks' in reverted).toBe(false);
    expect(reverted.completionMode).toEqual({ type: 'counter', targetCount: 4 });
    expect(getActiveProfile(state).dailyState.taskCounts[sub0Id]).toBeUndefined();

    // Deleting a recurring task with subtasks also cleans up subtask DailyState keys
    state = updateRecurringTask(
      state,
      created.id,
      {
        title: '秘密任务',
        subtasks: [
          { title: '子任务A', completionMode: { type: 'checkbox' } },
        ],
      },
      now,
    );
    const readdedSubId =
      getActiveProfile(state).tasks[0].kind === 'recurring'
        ? getActiveProfile(state).tasks[0].subtasks![0].id
        : '';
    state = toggleTaskCompletion(state, created.id, now);
    expect(getActiveProfile(state).dailyState.completedTaskIds[readdedSubId]).toBe(true);

    state = deleteRecurringTask(state, created.id, now);
    expect(getActiveProfile(state).dailyState.completedTaskIds[readdedSubId]).toBeUndefined();
  });

  it('derives parent completion from subtasks, supports individual subtask toggling & counter stepping, and expands progress & rollover history', () => {
    const storage = createMemoryStorage();
    const day1 = new Date('2026-06-15T05:00:00.000Z'); // Game Day 2026-06-15

    let state = loadState(storage, day1);
    state = addRecurringTask(
      state,
      {
        title: '秘密任务',
        subtasks: [
          { title: '发送秘密任务', completionMode: { type: 'counter', targetCount: 5 } },
          { title: '协助秘密任务', completionMode: { type: 'checkbox' } },
          { title: '掠夺秘密任务', completionMode: { type: 'counter', targetCount: 4 } },
        ],
      },
      day1,
    );
    state = addRecurringTask(state, { title: '雷达任务' }, day1);
    state = addRecurringTask(
      state,
      {
        title: '已暂停合集',
        paused: true,
        subtasks: [
          { title: '子项1', completionMode: { type: 'checkbox' } },
          { title: '子项2', completionMode: { type: 'checkbox' } },
        ],
      },
      day1,
    );

    const bundle = getActiveProfile(state).tasks[0];
    const flat = getActiveProfile(state).tasks[1];
    if (bundle.kind !== 'recurring' || !bundle.subtasks) {
      throw new Error('Expected bundle task');
    }
    const [subSend, subAssist, subPlunder] = bundle.subtasks;

    // Initial expanded daily progress: 3 subtasks + 1 flat = 4 total (paused excluded)
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 0,
      total: 4,
      percentage: 0,
    });

    // Step counter subtask + and -
    state = adjustSubtaskCounter(state, bundle.id, subSend.id, 1, day1);
    state = adjustSubtaskCounter(state, bundle.id, subSend.id, 1, day1);
    state = adjustSubtaskCounter(state, bundle.id, subSend.id, -1, day1);
    expect(getSubtaskCounterValue(subSend, getActiveProfile(state).dailyState)).toBe(1);
    expect(isSubtaskCompleted(subSend, getActiveProfile(state).dailyState)).toBe(false);

    // One-click fill counter subtask via toggleSubtaskCompletion
    state = toggleSubtaskCompletion(state, bundle.id, subSend.id, day1);
    expect(getSubtaskCounterValue(subSend, getActiveProfile(state).dailyState)).toBe(5);
    expect(isSubtaskCompleted(subSend, getActiveProfile(state).dailyState)).toBe(true);

    // Toggle checkbox subtask
    state = toggleSubtaskCompletion(state, bundle.id, subAssist.id, day1);
    expect(isSubtaskCompleted(subAssist, getActiveProfile(state).dailyState)).toBe(true);

    // Parent still incomplete because subPlunder is 0/4
    expect(isTaskCompleted(bundle, getActiveProfile(state).dailyState)).toBe(false);
    expect(getTaskSubtaskProgress(bundle, getActiveProfile(state).dailyState)).toEqual({
      completed: 2,
      total: 3,
    });
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 2,
      total: 4,
      percentage: 50,
    });

    // Completing flat task makes progress 3/4 = 75%
    state = toggleTaskCompletion(state, flat.id, day1);
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 3,
      total: 4,
      percentage: 75,
    });

    // Clicking parent checkbox while incomplete completes remaining subtasks (subPlunder -> 4/4)
    state = toggleTaskCompletion(state, bundle.id, day1);
    expect(getSubtaskCounterValue(subPlunder, getActiveProfile(state).dailyState)).toBe(4);
    expect(isTaskCompleted(bundle, getActiveProfile(state).dailyState)).toBe(true);
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 4,
      total: 4,
      percentage: 100,
    });

    // Clicking parent checkbox when all complete resets all subtasks
    state = toggleTaskCompletion(state, bundle.id, day1);
    expect(isTaskCompleted(bundle, getActiveProfile(state).dailyState)).toBe(false);
    expect(getSubtaskCounterValue(subSend, getActiveProfile(state).dailyState)).toBe(0);
    expect(isSubtaskCompleted(subAssist, getActiveProfile(state).dailyState)).toBe(false);
    expect(getSubtaskCounterValue(subPlunder, getActiveProfile(state).dailyState)).toBe(0);
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 1,
      total: 4,
      percentage: 25,
    });

    // Complete 2 subtasks (total 3/4 = 75%) before crossing UTC-2 Game Day rollover
    state = toggleSubtaskCompletion(state, bundle.id, subSend.id, day1);
    state = toggleSubtaskCompletion(state, bundle.id, subAssist.id, day1);
    const day2 = new Date('2026-06-16T02:05:00.000Z'); // Game Day 2026-06-16
    const rolled = reconcileGameDay(state, day2);
    const rolledProfile = getActiveProfile(rolled);

    expect(rolledProfile.dailyState.gameDay).toBe('2026-06-16');
    expect(rolledProfile.dailyState.completedTaskIds).toEqual({});
    expect(rolledProfile.dailyState.taskCounts).toEqual({});
    expect(rolledProfile.history).toEqual([
      {
        gameDay: '2026-06-15',
        completed: 3,
        total: 4,
        percentage: 75,
      },
    ]);
    expect(calculateDailyProgress(rolledProfile)).toEqual({
      completed: 0,
      total: 4,
      percentage: 0,
    });
    const summary = calculateHistorySummary(rolledProfile);
    const yesterdaySlot = summary.days.find((d) => d.gameDay === '2026-06-15');
    expect(yesterdaySlot).toMatchObject({ completed: 3, total: 4, percentage: 75 });

    // Unpausing paused bundle immediately adds its 2 subtasks to today's total (4 -> 6)
    const unpaused = toggleTaskPaused(rolled, rolledProfile.tasks[2].id, day2);
    expect(calculateDailyProgress(getActiveProfile(unpaused))).toEqual({
      completed: 0,
      total: 6,
      percentage: 0,
    });
  });
});
