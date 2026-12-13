import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../test/environment';
import {
  addLimitedTimeTask,
  addRecurringTask,
  adjustCounterTask,
  getAbsorbableFlatTasks,
  getActiveProfile,
  getSubtaskCounterValue,
  isSubtaskCompleted,
  isTaskCompleted,
  loadState,
  toggleTaskCompletion,
  updateLimitedTimeTask,
  updateRecurringTask,
} from './store';
import { safeMergeAppStates } from './sync';

describe('Convert & Absorb Flat Tasks — Pure Store', () => {
  it('migrates seedProgress into DailyState when converting a flat recurring task into its first subtask and clears old parent flat keys', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');

    let state = loadState(storage, now);
    state = addRecurringTask(
      state,
      {
        title: '发送秘密任务',
        notes: '优先金色',
        completionMode: { type: 'counter', targetCount: 5 },
      },
      now,
    );
    state = addRecurringTask(
      state,
      {
        title: '联盟捐献',
        completionMode: { type: 'checkbox' },
      },
      now,
    );

    const [counterTask, checkboxTask] = getActiveProfile(state).tasks;
    state = adjustCounterTask(state, counterTask.id, 3, now);
    state = toggleTaskCompletion(state, checkboxTask.id, now);

    // Convert counter task into its first subtask carrying seedProgress: 3/5
    state = updateRecurringTask(
      state,
      counterTask.id,
      {
        title: '秘密任务',
        subtasks: [
          {
            title: '发送秘密任务',
            notes: '优先金色',
            completionMode: { type: 'counter', targetCount: 5 },
            seedProgress: { completed: false, counterValue: 3 },
          },
        ],
      },
      now,
    );

    // Convert completed checkbox task into its first subtask carrying seedProgress: completed=true
    state = updateRecurringTask(
      state,
      checkboxTask.id,
      {
        title: '每日联盟',
        subtasks: [
          {
            title: '联盟捐献',
            completionMode: { type: 'checkbox' },
            seedProgress: { completed: true },
          },
        ],
      },
      now,
    );

    const profile = getActiveProfile(state);
    const updatedCounter = profile.tasks.find((t) => t.id === counterTask.id)!;
    const updatedCheckbox = profile.tasks.find((t) => t.id === checkboxTask.id)!;

    expect(updatedCounter.subtasks).toHaveLength(1);
    const counterSub = updatedCounter.subtasks![0];
    expect(counterSub.id.startsWith('sub_')).toBe(true);
    expect('seedProgress' in counterSub).toBe(false);
    expect(getSubtaskCounterValue(counterSub, profile.dailyState)).toBe(3);
    expect(isSubtaskCompleted(counterSub, profile.dailyState)).toBe(false);
    expect(isTaskCompleted(updatedCounter, profile.dailyState)).toBe(false);
    expect(profile.dailyState.taskCounts[counterTask.id]).toBeUndefined();

    expect(updatedCheckbox.subtasks).toHaveLength(1);
    const checkboxSub = updatedCheckbox.subtasks![0];
    expect(checkboxSub.id.startsWith('sub_')).toBe(true);
    expect(isSubtaskCompleted(checkboxSub, profile.dailyState)).toBe(true);
    expect(isTaskCompleted(updatedCheckbox, profile.dailyState)).toBe(true);
    expect(profile.dailyState.completedTaskIds[checkboxTask.id]).toBeUndefined();
  });

  it('filters eligible absorbable recurring tasks strictly, absorbs multiple flat tasks atomically with progress migration, cleans DailyState, and records sync tombstones', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');
    const later = new Date('2026-06-15T06:00:00.000Z');

    let remoteState = loadState(storage, now);
    remoteState = addRecurringTask(
      remoteState,
      { title: '发送秘密任务', notes: '优先金色', completionMode: { type: 'counter', targetCount: 5 } },
      now,
    );
    remoteState = addRecurringTask(
      remoteState,
      { title: '掠夺秘密任务', notes: '每日4次', completionMode: { type: 'counter', targetCount: 4 } },
      now,
    );
    remoteState = addRecurringTask(
      remoteState,
      { title: '协助秘密任务', completionMode: { type: 'checkbox' } },
      now,
    );
    remoteState = addRecurringTask(
      remoteState,
      {
        title: '已有子任务的周期任务',
        subtasks: [{ title: '子项A', completionMode: { type: 'checkbox' } }],
      },
      now,
    );
    remoteState = addLimitedTimeTask(
      remoteState,
      { title: '同角色限时任务', deadlineAt: '2026-06-20T01:59:59.000Z' },
      now,
    );

    // Clone device snapshot before local absorption to test Safe Merge tombstone behavior
    let localState = structuredClone(remoteState);

    const [sendTask, plunderTask, assistTask] = getActiveProfile(localState).tasks;
    localState = adjustCounterTask(localState, sendTask.id, 4, now);
    localState = adjustCounterTask(localState, plunderTask.id, 2, now);
    localState = toggleTaskCompletion(localState, assistTask.id, now);

    // Verify eligibility filtering strictly returns only other flat recurring tasks
    const eligible = getAbsorbableFlatTasks(
      getActiveProfile(localState),
      sendTask.id,
      'recurring',
    );
    expect(eligible.map((t) => t.id)).toEqual([plunderTask.id, assistTask.id]);

    // Convert sendTask to first subtask AND absorb plunderTask + assistTask
    localState = updateRecurringTask(
      localState,
      sendTask.id,
      {
        title: '秘密任务',
        subtasks: [
          {
            title: '发送秘密任务',
            notes: '优先金色',
            completionMode: { type: 'counter', targetCount: 5 },
            seedProgress: { counterValue: 4 },
          },
        ],
        absorbTaskIds: [plunderTask.id, assistTask.id, 'non-existent-id'],
      },
      later,
    );

    const profile = getActiveProfile(localState);
    expect(profile.tasks.map((t) => t.id)).not.toContain(plunderTask.id);
    expect(profile.tasks.map((t) => t.id)).not.toContain(assistTask.id);

    const parent = profile.tasks.find((t) => t.id === sendTask.id)!;
    expect(parent.title).toBe('秘密任务');
    expect(parent.subtasks).toHaveLength(3);
    expect(parent.subtasks?.map((s) => s.title)).toEqual([
      '发送秘密任务',
      '掠夺秘密任务',
      '协助秘密任务',
    ]);
    expect(parent.subtasks?.[1].notes).toBe('每日4次');
    expect(getSubtaskCounterValue(parent.subtasks![0], profile.dailyState)).toBe(4);
    expect(getSubtaskCounterValue(parent.subtasks![1], profile.dailyState)).toBe(2);
    expect(isSubtaskCompleted(parent.subtasks![2], profile.dailyState)).toBe(true);

    // Old standalone DailyState keys are cleaned up
    expect(profile.dailyState.taskCounts[sendTask.id]).toBeUndefined();
    expect(profile.dailyState.taskCounts[plunderTask.id]).toBeUndefined();
    expect(profile.dailyState.completedTaskIds[assistTask.id]).toBeUndefined();

    // Tombstones recorded for absorbed tasks
    expect(localState.tombstones?.tasks?.[`${profile.id}:${plunderTask.id}`]).toBe(
      later.toISOString(),
    );
    expect(localState.tombstones?.tasks?.[`${profile.id}:${assistTask.id}`]).toBe(
      later.toISOString(),
    );

    // Safe Merge with remote device still holding old flat tasks must NOT resurrect them
    const merged = safeMergeAppStates(localState, remoteState, later);
    const mergedTaskIds = getActiveProfile(merged).tasks.map((t) => t.id);
    expect(mergedTaskIds).not.toContain(plunderTask.id);
    expect(mergedTaskIds).not.toContain(assistTask.id);
  });

  it('filters eligible limited tasks, absorbs flat limited tasks with cross-day progress, re-derives parent completion without same-day auto-archive, and records tombstones', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');
    const later = new Date('2026-06-15T07:00:00.000Z');
    const nextDay = new Date('2026-06-16T05:00:00.000Z');

    let remoteState = loadState(storage, now);
    remoteState = addLimitedTimeTask(
      remoteState,
      {
        title: '战令阶段一',
        notes: '保留进度',
        completionMode: { type: 'counter', targetCount: 5 },
        deadlineAt: '2026-06-20T01:59:59.000Z',
      },
      now,
    );
    remoteState = addLimitedTimeTask(
      remoteState,
      {
        title: '战令阶段二',
        completionMode: { type: 'checkbox' },
        deadlineAt: '2026-06-20T01:59:59.000Z',
      },
      now,
    );
    remoteState = addLimitedTimeTask(
      remoteState,
      {
        title: '已完成但待归档限时',
        completionMode: { type: 'checkbox' },
        deadlineAt: '2026-06-20T01:59:59.000Z',
      },
      now,
    );
    remoteState = addLimitedTimeTask(
      remoteState,
      {
        title: '已归档旧限时',
        completionMode: { type: 'checkbox' },
        deadlineAt: '2026-06-15T03:00:00.000Z', // expired -> auto-archived
      },
      now,
    );
    remoteState = addLimitedTimeTask(
      remoteState,
      {
        title: '已有子任务限时',
        deadlineAt: '2026-06-20T01:59:59.000Z',
        subtasks: [{ title: '子1', completionMode: { type: 'checkbox' } }],
      },
      now,
    );
    remoteState = addRecurringTask(
      remoteState,
      { title: '同角色周期任务', completionMode: { type: 'checkbox' } },
      now,
    );

    let localState = structuredClone(remoteState);
    const [stage1, stage2, completedLimited] = getActiveProfile(localState).tasks;
    localState = adjustCounterTask(localState, stage1.id, 3, now);
    localState = toggleTaskCompletion(localState, stage2.id, now);
    localState = toggleTaskCompletion(localState, completedLimited.id, now);

    // Eligibility check: only other non-archived flat limited tasks
    const eligible = getAbsorbableFlatTasks(
      getActiveProfile(localState),
      stage1.id,
      'limited',
    );
    expect(eligible.map((t) => t.id)).toEqual([stage2.id, completedLimited.id]);

    // Case A: completedLimited (completed) absorbs stage1 (3/5 incomplete) -> clears completedAt
    let caseA = updateLimitedTimeTask(
      localState,
      completedLimited.id,
      {
        title: '限时合集A',
        deadlineAt: '2026-06-20T01:59:59.000Z',
        subtasks: [
          {
            title: '已完成但待归档限时',
            completionMode: { type: 'checkbox' },
            seedProgress: { completed: true },
          },
        ],
        absorbTaskIds: [stage1.id],
      },
      later,
    );
    const profileA = getActiveProfile(caseA);
    expect(profileA.tasks.find((t) => t.id === stage1.id)).toBeUndefined();
    const parentA = profileA.tasks.find((t) => t.id === completedLimited.id)!;
    if (parentA.kind !== 'limited') throw new Error('Expected limited');
    expect(parentA.subtasks).toHaveLength(2);
    expect(parentA.subtasks?.[0].completed).toBe(true);
    expect(parentA.subtasks?.[1].counterValue).toBe(3);
    expect(parentA.subtasks?.[1].completed).toBe(false);
    expect(parentA.completedAt).toBeUndefined();
    expect(parentA.completedGameDay).toBeUndefined();
    expect(parentA.archivedAt).toBeUndefined();
    expect(caseA.tombstones?.tasks?.[`${profileA.id}:${stage1.id}`]).toBe(
      later.toISOString(),
    );

    // Case B: incomplete stage1 absorbs completed stage2, and stage1 is lowered to target 3 (3/3 complete) -> completedAt derived immediately without same-day auto-archive
    let caseB = updateLimitedTimeTask(
      localState,
      stage1.id,
      {
        title: '战令总任务',
        deadlineAt: '2026-06-20T01:59:59.000Z',
        subtasks: [
          {
            title: '战令阶段一',
            completionMode: { type: 'counter', targetCount: 3 },
            seedProgress: { counterValue: 3 },
          },
        ],
        absorbTaskIds: [stage2.id],
      },
      later,
    );
    const profileB = getActiveProfile(caseB);
    expect(profileB.tasks.find((t) => t.id === stage2.id)).toBeUndefined();
    const parentB = profileB.tasks.find((t) => t.id === stage1.id)!;
    if (parentB.kind !== 'limited') throw new Error('Expected limited');
    expect(parentB.subtasks).toHaveLength(2);
    expect(parentB.subtasks?.[0]).toMatchObject({ counterValue: 3, completed: true });
    expect(parentB.subtasks?.[1]).toMatchObject({ completed: true, counterValue: 0 });
    expect(parentB.completedAt).toBe(later.toISOString());
    expect(parentB.completedGameDay).toBe('2026-06-15');
    expect(parentB.archivedAt).toBeUndefined();
    expect(caseB.tombstones?.tasks?.[`${profileB.id}:${stage2.id}`]).toBe(
      later.toISOString(),
    );

    // Safe Merge must not resurrect absorbed limited task
    const merged = safeMergeAppStates(caseB, remoteState, nextDay);
    expect(
      getActiveProfile(merged).tasks.find((t) => t.id === stage2.id),
    ).toBeUndefined();
  });
});
