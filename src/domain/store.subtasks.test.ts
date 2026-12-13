import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../test/environment';
import {
  STORAGE_KEY,
  addLimitedTimeTask,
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
  restoreLimitedTimeTask,
  saveState,
  toggleSubtaskCompletion,
  toggleTaskCompletion,
  toggleTaskPaused,
  updateLimitedTimeTask,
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

describe('Limited-Time Event Task Subtasks — Domain Model, Sanitization & Lifecycle', () => {
  it('hydrates legacy limited tasks without subtasks, sanitizes limited subtasks on hydration and save, preserves progress on edit, and reverts cleanly to flat', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z'); // Game Day 2026-06-15
    const deadlineAt = '2026-06-20T02:00:00.000Z';

    // 1. Legacy schemaVersion: 1 limited task without subtasks
    let state = loadState(storage, now);
    state = addLimitedTimeTask(
      state,
      { title: 'Legacy Limited', deadlineAt, completionMode: { type: 'checkbox' } },
      now,
    );
    saveState(storage, state);
    const raw = JSON.parse(storage.getItem(STORAGE_KEY)!);
    delete raw.profiles[0].tasks[0].subtasks;
    storage.setItem(STORAGE_KEY, JSON.stringify(raw));

    const hydrated = loadState(storage, now);
    const legacyTask = getActiveProfile(hydrated).tasks[0];
    expect(legacyTask.kind).toBe('limited');
    if (legacyTask.kind === 'limited') {
      expect(legacyTask.subtasks).toBeUndefined();
      expect('subtasks' in legacyTask).toBe(false);
    }

    // Creating with empty subtasks omits subtasks
    const withEmpty = addLimitedTimeTask(
      hydrated,
      { title: 'Empty Limited Subtasks', deadlineAt, subtasks: [] },
      now,
    );
    const secondTask = getActiveProfile(withEmpty).tasks[1];
    expect(secondTask.kind).toBe('limited');
    if (secondTask.kind === 'limited') {
      expect(secondTask.subtasks).toBeUndefined();
      expect('subtasks' in secondTask).toBe(false);
    }

    // 2. Hydration sanitization: drops empty titles, deduplicates IDs, clamps counterValue,
    // syncs completed = counterValue >= targetCount, and re-derives parent completedAt/completedGameDay without archiving today
    const rawHydrate = JSON.parse(JSON.stringify(hydrated));
    rawHydrate.profiles[0].tasks.push({
      id: 'task-limited-hydrate',
      kind: 'limited',
      title: '节日庆典活动',
      category: 'event',
      icon: { kind: 'tactical', badgeId: 'shiny-star' },
      completionMode: { type: 'checkbox' },
      deadlineAt,
      counterValue: 0,
      subtasks: [
        {
          id: 'sub_dup',
          title: '  击败精英怪  ',
          notes: '  组队更快  ',
          completionMode: { type: 'counter', targetCount: 5 },
          completed: false, // stale flag, counterValue >= targetCount should sync completed=true
          counterValue: 9, // should clamp to 5
        },
        {
          id: 'sub_dup', // duplicate ID should be deduplicated
          title: '领取每日礼包',
          completionMode: { type: 'checkbox' },
          completed: true,
          counterValue: 3, // checkbox subtask resets counterValue to 0
        },
        {
          id: 'sub_empty',
          title: '   ', // empty title dropped
          completionMode: { type: 'checkbox' },
          completed: false,
          counterValue: 0,
        },
      ],
      order: 2,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });
    storage.setItem(STORAGE_KEY, JSON.stringify(rawHydrate));

    const sanitizedState = loadState(storage, now);
    const hydratedLimited = getActiveProfile(sanitizedState).tasks.find(
      (t) => t.id === 'task-limited-hydrate',
    );
    expect(hydratedLimited?.kind).toBe('limited');
    if (!hydratedLimited || hydratedLimited.kind !== 'limited') {
      throw new Error('Expected limited task');
    }
    expect(hydratedLimited.subtasks).toHaveLength(2);
    expect(hydratedLimited.subtasks![0]).toMatchObject({
      id: 'sub_dup',
      title: '击败精英怪',
      notes: '组队更快',
      completionMode: { type: 'counter', targetCount: 5 },
      completed: true,
      counterValue: 5,
    });
    expect(hydratedLimited.subtasks![1].id).not.toBe('sub_dup');
    expect(hydratedLimited.subtasks![1].id.startsWith('sub_')).toBe(true);
    expect(hydratedLimited.subtasks![1]).toMatchObject({
      title: '领取每日礼包',
      completionMode: { type: 'checkbox' },
      completed: true,
      counterValue: 0,
    });
    // Derived parent completion stamps set without auto-archiving on the same Game Day
    expect(hydratedLimited.completedAt).toBeDefined();
    expect(hydratedLimited.completedGameDay).toBe('2026-06-15');
    expect(hydratedLimited.archivedAt).toBeUndefined();

    // 3. Create via addLimitedTimeTask & edit via updateLimitedTimeTask preserving existing subtask progress by ID
    let createdState = addLimitedTimeTask(
      hydrated,
      {
        title: '限时战令冲刺',
        deadlineAt,
        subtasks: [
          {
            title: '  完成战役  ',
            notes: '  困难模式  ',
            completionMode: { type: 'counter', targetCount: 5 },
            seedProgress: { counterValue: 3 },
          },
          {
            title: '   ',
            completionMode: { type: 'checkbox' },
          },
          {
            title: '分享战报',
            completionMode: { type: 'checkbox' },
          },
        ],
      },
      now,
    );
    const createdTask = getActiveProfile(createdState).tasks.find(
      (t) => t.title === '限时战令冲刺',
    );
    if (!createdTask || createdTask.kind !== 'limited' || !createdTask.subtasks) {
      throw new Error('Expected created limited task with subtasks');
    }
    expect(createdTask.subtasks).toHaveLength(2);
    expect(createdTask.subtasks[0]).toMatchObject({
      title: '完成战役',
      notes: '困难模式',
      completed: false,
      counterValue: 3,
    });
    expect(createdTask.subtasks[0].id.startsWith('sub_')).toBe(true);
    expect(createdTask.completedAt).toBeUndefined();

    // Edit: lower targetCount of sub0 from 5 -> 3 (clamped 3 >= 3 -> completed!) and remove sub1 -> all complete!
    // Must derive parent completedAt & completedGameDay WITHOUT auto-archiving on the same Game Day
    createdState = updateLimitedTimeTask(
      createdState,
      createdTask.id,
      {
        title: '限时战令冲刺',
        deadlineAt,
        subtasks: [
          {
            id: createdTask.subtasks[0].id,
            title: '完成战役（改）',
            completionMode: { type: 'counter', targetCount: 3 },
          },
        ],
      },
      now,
    );
    const editedComplete = getActiveProfile(createdState).tasks.find(
      (t) => t.id === createdTask.id,
    );
    if (!editedComplete || editedComplete.kind !== 'limited' || !editedComplete.subtasks) {
      throw new Error('Expected edited limited task');
    }
    expect(editedComplete.subtasks[0]).toMatchObject({
      id: createdTask.subtasks[0].id,
      title: '完成战役（改）',
      counterValue: 3,
      completed: true,
    });
    expect(editedComplete.completedAt).toBe(now.toISOString());
    expect(editedComplete.completedGameDay).toBe('2026-06-15');
    expect(editedComplete.archivedAt).toBeUndefined();

    // Edit again: add a new incomplete subtask while preserving sub0's progress -> clears parent completedAt/completedGameDay
    createdState = updateLimitedTimeTask(
      createdState,
      createdTask.id,
      {
        title: '限时战令冲刺',
        deadlineAt,
        subtasks: [
          {
            id: createdTask.subtasks[0].id,
            title: '完成战役（改）',
            completionMode: { type: 'counter', targetCount: 3 },
          },
          {
            title: '额外挑战',
            completionMode: { type: 'checkbox' },
          },
        ],
      },
      now,
    );
    const editedIncomplete = getActiveProfile(createdState).tasks.find(
      (t) => t.id === createdTask.id,
    );
    if (!editedIncomplete || editedIncomplete.kind !== 'limited' || !editedIncomplete.subtasks) {
      throw new Error('Expected edited incomplete limited task');
    }
    expect(editedIncomplete.subtasks[0].counterValue).toBe(3);
    expect(editedIncomplete.subtasks[0].completed).toBe(true);
    expect(editedIncomplete.subtasks[1].completed).toBe(false);
    expect(editedIncomplete.completedAt).toBeUndefined();
    expect(editedIncomplete.completedGameDay).toBeUndefined();

    // Edit: clearing all subtasks reverts cleanly to flat task
    createdState = updateLimitedTimeTask(
      createdState,
      createdTask.id,
      {
        title: '限时战令冲刺',
        deadlineAt,
        completionMode: { type: 'counter', targetCount: 4 },
        subtasks: [],
      },
      now,
    );
    const reverted = getActiveProfile(createdState).tasks.find(
      (t) => t.id === createdTask.id,
    );
    if (!reverted || reverted.kind !== 'limited') {
      throw new Error('Expected reverted limited task');
    }
    expect(reverted.subtasks).toBeUndefined();
    expect('subtasks' in reverted).toBe(false);
    expect(reverted.completionMode).toEqual({ type: 'counter', targetCount: 4 });
    expect(reverted.completedAt).toBeUndefined();
  });

  it('persists limited subtask progress across UTC-2 Game Days, derives/clears parent completion, auto-archives on rollover or expiry, resets subtasks on restore, and expands progress & history', () => {
    const storage = createMemoryStorage();
    const day1 = new Date('2026-06-15T05:00:00.000Z'); // Game Day 2026-06-15
    const day2 = new Date('2026-06-16T02:05:00.000Z'); // Game Day 2026-06-16
    const day3 = new Date('2026-06-17T02:05:00.000Z'); // Game Day 2026-06-17
    const day4 = new Date('2026-06-18T02:05:00.000Z'); // Game Day 2026-06-18

    let state = loadState(storage, day1);
    state = addLimitedTimeTask(
      state,
      {
        title: '周年庆典',
        deadlineAt: '2026-06-20T02:00:00.000Z',
        subtasks: [
          { title: '累计消耗体力', completionMode: { type: 'counter', targetCount: 3 } },
          { title: '分享庆典海报', completionMode: { type: 'checkbox' } },
        ],
      },
      day1,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: '短期限时冲刺',
        deadlineAt: '2026-06-16T10:00:00.000Z', // expires during Game Day 2026-06-16
        subtasks: [
          { title: '完成首领挑战', completionMode: { type: 'checkbox' } },
          { title: '兑换商店宝箱', completionMode: { type: 'counter', targetCount: 2 } },
        ],
      },
      day1,
    );

    const profile1 = getActiveProfile(state);
    const eventTask = profile1.tasks[0];
    const shortTask = profile1.tasks[1];
    if (
      eventTask.kind !== 'limited' ||
      !eventTask.subtasks ||
      shortTask.kind !== 'limited' ||
      !shortTask.subtasks
    ) {
      throw new Error('Expected limited tasks with subtasks');
    }
    const [subStamina, subShare] = eventTask.subtasks;
    const [subBoss] = shortTask.subtasks;

    // Initial expanded daily progress: 2 + 2 = 4 total
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 0,
      total: 4,
      percentage: 0,
    });

    // Day 1: step counter subtask +2/-1 -> 1/3, and complete checkbox subtask -> 1/2 subtasks done
    state = adjustSubtaskCounter(state, eventTask.id, subStamina.id, 1, day1);
    state = adjustSubtaskCounter(state, eventTask.id, subStamina.id, 1, day1);
    state = adjustSubtaskCounter(state, eventTask.id, subStamina.id, -1, day1);
    state = toggleSubtaskCompletion(state, eventTask.id, subShare.id, day1);

    let updatedEvent = getActiveProfile(state).tasks.find((t) => t.id === eventTask.id)!;
    if (updatedEvent.kind !== 'limited' || !updatedEvent.subtasks) {
      throw new Error('Expected limited task');
    }
    expect(getSubtaskCounterValue(updatedEvent.subtasks[0], getActiveProfile(state).dailyState)).toBe(1);
    expect(isSubtaskCompleted(updatedEvent.subtasks[0], getActiveProfile(state).dailyState)).toBe(false);
    expect(isSubtaskCompleted(updatedEvent.subtasks[1], getActiveProfile(state).dailyState)).toBe(true);
    expect(getTaskSubtaskProgress(updatedEvent, getActiveProfile(state).dailyState)).toEqual({
      completed: 1,
      total: 2,
    });
    expect(isTaskCompleted(updatedEvent, getActiveProfile(state).dailyState)).toBe(false);
    expect(updatedEvent.completedAt).toBeUndefined();
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 1,
      total: 4,
      percentage: 25,
    });

    // Day 1 -> Day 2 rollover: limited subtask progress MUST persist across UTC-2 Game Day rollover
    state = reconcileGameDay(state, day2);
    const profileDay2 = getActiveProfile(state);
    expect(profileDay2.dailyState.gameDay).toBe('2026-06-16');
    expect(profileDay2.history).toEqual([
      { gameDay: '2026-06-15', completed: 1, total: 4, percentage: 25 },
    ]);
    updatedEvent = profileDay2.tasks.find((t) => t.id === eventTask.id)!;
    if (updatedEvent.kind !== 'limited' || !updatedEvent.subtasks) {
      throw new Error('Expected limited task');
    }
    expect(updatedEvent.subtasks[0].counterValue).toBe(1);
    expect(updatedEvent.subtasks[1].completed).toBe(true);
    expect(calculateDailyProgress(profileDay2)).toEqual({
      completed: 1,
      total: 4,
      percentage: 25,
    });

    // Day 2: complete remaining stamina subtask via one-click toggle -> parent gets completedAt & completedGameDay without archiving today
    state = toggleSubtaskCompletion(state, eventTask.id, subStamina.id, day2);
    updatedEvent = getActiveProfile(state).tasks.find((t) => t.id === eventTask.id)!;
    if (updatedEvent.kind !== 'limited' || !updatedEvent.subtasks) {
      throw new Error('Expected limited task');
    }
    expect(updatedEvent.subtasks[0]).toMatchObject({ counterValue: 3, completed: true });
    expect(updatedEvent.completedAt).toBe(day2.toISOString());
    expect(updatedEvent.completedGameDay).toBe('2026-06-16');
    expect(updatedEvent.archivedAt).toBeUndefined();
    expect(isTaskCompleted(updatedEvent, getActiveProfile(state).dailyState)).toBe(true);
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 2,
      total: 4,
      percentage: 50,
    });

    // Decrementing counter subtask on the same Game Day clears parent completion stamps
    state = adjustSubtaskCounter(state, eventTask.id, subStamina.id, -1, day2);
    updatedEvent = getActiveProfile(state).tasks.find((t) => t.id === eventTask.id)!;
    if (updatedEvent.kind !== 'limited' || !updatedEvent.subtasks) {
      throw new Error('Expected limited task');
    }
    expect(updatedEvent.subtasks[0]).toMatchObject({ counterValue: 2, completed: false });
    expect(updatedEvent.completedAt).toBeUndefined();
    expect(updatedEvent.completedGameDay).toBeUndefined();
    expect(isTaskCompleted(updatedEvent, getActiveProfile(state).dailyState)).toBe(false);

    // Parent toggleTaskCompletion completes all subtasks when incomplete, and resets all when all complete
    state = toggleTaskCompletion(state, eventTask.id, day2);
    updatedEvent = getActiveProfile(state).tasks.find((t) => t.id === eventTask.id)!;
    if (updatedEvent.kind !== 'limited' || !updatedEvent.subtasks) {
      throw new Error('Expected limited task');
    }
    expect(updatedEvent.subtasks[0]).toMatchObject({ counterValue: 3, completed: true });
    expect(updatedEvent.subtasks[1]).toMatchObject({ completed: true });
    expect(updatedEvent.completedAt).toBe(day2.toISOString());
    expect(updatedEvent.completedGameDay).toBe('2026-06-16');

    state = toggleTaskCompletion(state, eventTask.id, day2);
    updatedEvent = getActiveProfile(state).tasks.find((t) => t.id === eventTask.id)!;
    if (updatedEvent.kind !== 'limited' || !updatedEvent.subtasks) {
      throw new Error('Expected limited task');
    }
    expect(updatedEvent.subtasks[0]).toMatchObject({ counterValue: 0, completed: false });
    expect(updatedEvent.subtasks[1]).toMatchObject({ completed: false });
    expect(updatedEvent.completedAt).toBeUndefined();
    expect(updatedEvent.completedGameDay).toBeUndefined();

    // Complete eventTask again on Day 2, and complete 1 subtask of shortTask before shortTask expires during Day 2
    state = toggleTaskCompletion(state, eventTask.id, day2);
    state = toggleSubtaskCompletion(state, shortTask.id, subBoss.id, day2);

    // Advance to later on Day 2 after shortTask expires (2026-06-16T11:00:00Z, still Game Day 2026-06-16):
    // shortTask auto-archives with reason 'expired'; eventTask stays completed active until Day 3
    const day2AfterShortExpiry = new Date('2026-06-16T11:00:00.000Z');
    state = reconcileGameDay(state, day2AfterShortExpiry);
    const archivedShort = getActiveProfile(state).tasks.find((t) => t.id === shortTask.id)!;
    if (archivedShort.kind !== 'limited') {
      throw new Error('Expected limited task');
    }
    expect(archivedShort.archivedAt).toBe(day2AfterShortExpiry.toISOString());
    expect(archivedShort.archiveReason).toBe('expired');

    // Day 2 -> Day 3 rollover: eventTask (completed on Day 2) auto-archives with reason 'completed',
    // Day 2 history counts eventTask's 2 subtasks as completed (2/2 = 100%, since expired shortTask was archived mid-day),
    // and Day 3 progress drops to 0/0 (contributes 0 once archived).
    state = reconcileGameDay(state, day3);
    const profileDay3 = getActiveProfile(state);
    const archivedEvent = profileDay3.tasks.find((t) => t.id === eventTask.id)!;
    if (archivedEvent.kind !== 'limited') {
      throw new Error('Expected limited task');
    }
    expect(archivedEvent.archivedAt).toBe(day3.toISOString());
    expect(archivedEvent.archiveReason).toBe('completed');
    expect(profileDay3.history.find((h) => h.gameDay === '2026-06-16')).toEqual({
      gameDay: '2026-06-16',
      completed: 2,
      total: 2,
      percentage: 100,
    });
    expect(calculateDailyProgress(profileDay3)).toEqual({
      completed: 0,
      total: 0,
      percentage: 0,
    });

    // Also verify same-day completed + archived limited task counts all subtasks on its completion Game Day:
    // Add a fresh task on Day 3 expiring in 1 hour, complete all subtasks, then cross expiry on the same Game Day
    const day3Later = new Date('2026-06-17T04:00:00.000Z');
    state = addLimitedTimeTask(
      state,
      {
        title: '当日闪击',
        deadlineAt: '2026-06-17T03:00:00.000Z', // already < day3Later? Use 03:30 at 02:30
        subtasks: [
          { title: '步骤1', completionMode: { type: 'checkbox' } },
          { title: '步骤2', completionMode: { type: 'counter', targetCount: 2 } },
        ],
      },
      new Date('2026-06-17T02:30:00.000Z'),
    );
    const blitzTask = getActiveProfile(state).tasks.find((t) => t.title === '当日闪击')!;
    state = toggleTaskCompletion(state, blitzTask.id, new Date('2026-06-17T02:45:00.000Z'));
    state = reconcileGameDay(state, day3Later); // expires after completion on Game Day 2026-06-17
    const archivedBlitz = getActiveProfile(state).tasks.find((t) => t.id === blitzTask.id)!;
    if (archivedBlitz.kind !== 'limited') {
      throw new Error('Expected limited task');
    }
    expect(archivedBlitz.archiveReason).toBe('completed');
    expect(archivedBlitz.completedGameDay).toBe('2026-06-17');
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 2,
      total: 2,
      percentage: 100,
    });

    // On Day 4, archivedBlitz contributes 0
    state = reconcileGameDay(state, day4);
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 0,
      total: 0,
      percentage: 0,
    });
    expect(calculateHistorySummary(getActiveProfile(state)).days.find((d) => d.gameDay === '2026-06-17')).toMatchObject({
      completed: 2,
      total: 2,
      percentage: 100,
    });

    // Restoring expired shortTask is blocked
    const restoreExpiredResult = restoreLimitedTimeTask(state, shortTask.id, day4);
    expect(
      getActiveProfile(restoreExpiredResult).tasks.find((t) => t.id === shortTask.id),
    ).toMatchObject({ archivedAt: day2AfterShortExpiry.toISOString() });

    // Restoring unexpired eventTask (deadline 2026-06-20) clears parent completion/archive stamps and resets every subtask
    state = restoreLimitedTimeTask(state, eventTask.id, day4);
    const restoredEvent = getActiveProfile(state).tasks.find((t) => t.id === eventTask.id)!;
    if (restoredEvent.kind !== 'limited' || !restoredEvent.subtasks) {
      throw new Error('Expected restored limited task');
    }
    expect(restoredEvent.archivedAt).toBeUndefined();
    expect(restoredEvent.archiveReason).toBeUndefined();
    expect(restoredEvent.completedAt).toBeUndefined();
    expect(restoredEvent.completedGameDay).toBeUndefined();
    expect(restoredEvent.subtasks).toEqual([
      expect.objectContaining({ id: subStamina.id, completed: false, counterValue: 0 }),
      expect.objectContaining({ id: subShare.id, completed: false, counterValue: 0 }),
    ]);
    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 0,
      total: 2,
      percentage: 0,
    });
  });
});
