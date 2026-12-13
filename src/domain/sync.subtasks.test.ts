import { describe, expect, it } from 'vitest';
import {
  addLimitedTimeTask,
  addRecurringTask,
  adjustSubtaskCounter,
  createInitialState,
  deleteTask,
  getActiveProfile,
  restoreLimitedTimeTask,
  toggleSubtaskCompletion,
  updateLimitedTimeTask,
  updateRecurringTask,
} from './store';
import {
  parseImportedBackup,
  safeMergeAppStates,
  serializeSyncedState,
} from './sync';
import type { LimitedTimeTask, RecurringTask } from './types';

describe('Subtasks — Gist Safe Merge & Backup Compatibility', () => {
  const t0 = new Date('2026-06-15T05:00:00.000Z');
  const t1 = new Date('2026-06-15T05:10:00.000Z');
  const t2 = new Date('2026-06-15T05:20:00.000Z');
  const tMerge = new Date('2026-06-15T05:30:00.000Z');

  it('retains surviving recurring subtask DailyState keys on Safe Merge, merges concurrent sibling progress, and prunes removed subtasks', () => {
    let base = createInitialState(t0);
    base = addRecurringTask(
      base,
      {
        title: '秘密任务',
        subtasks: [
          { title: '发送秘密任务', completionMode: { type: 'counter', targetCount: 5 } },
          { title: '协助秘密任务', completionMode: { type: 'checkbox' } },
          { title: '掠夺秘密任务', completionMode: { type: 'counter', targetCount: 4 } },
        ],
      },
      t0,
    );

    const baseTask = getActiveProfile(base).tasks[0] as RecurringTask;
    const [subSend, subAssist, subPlunder] = baseTask.subtasks!;

    // Device A (local): steps Send to 2/5 and checks Assist
    let local = adjustSubtaskCounter(base, baseTask.id, subSend.id, 2, t1);
    local = toggleSubtaskCompletion(local, baseTask.id, subAssist.id, t1);

    // Device B (remote): steps Send to 4/5 and steps Plunder to 3/4
    let remote = adjustSubtaskCounter(base, baseTask.id, subSend.id, 4, t2);
    remote = adjustSubtaskCounter(remote, baseTask.id, subPlunder.id, 3, t2);

    const merged = safeMergeAppStates(local, remote, tMerge);
    const mergedProfile = getActiveProfile(merged);

    expect(mergedProfile.dailyState.completedTaskIds[subAssist.id]).toBe(true);
    expect(mergedProfile.dailyState.taskCounts[subSend.id]).toBe(4);
    expect(mergedProfile.dailyState.taskCounts[subPlunder.id]).toBe(3);

    // Reverse order is deterministic
    const mergedReverse = safeMergeAppStates(remote, local, tMerge);
    expect(mergedReverse.profiles[0].dailyState).toEqual(mergedProfile.dailyState);

    // If newer device removes subPlunder, Safe Merge prunes subPlunder's DailyState key while keeping surviving subtasks
    const localRemovedSubtask = updateRecurringTask(
      local,
      baseTask.id,
      {
        title: '秘密任务',
        subtasks: [
          {
            id: subSend.id,
            title: subSend.title,
            completionMode: subSend.completionMode,
          },
          {
            id: subAssist.id,
            title: subAssist.title,
            completionMode: subAssist.completionMode,
          },
        ],
      },
      new Date('2026-06-15T05:25:00.000Z'),
    );

    const mergedAfterRemoval = safeMergeAppStates(localRemovedSubtask, remote, tMerge);
    const afterRemovalDaily = getActiveProfile(mergedAfterRemoval).dailyState;
    expect(afterRemovalDaily.completedTaskIds[subAssist.id]).toBe(true);
    expect(afterRemovalDaily.taskCounts[subSend.id]).toBe(4);
    expect(afterRemovalDaily.taskCounts[subPlunder.id]).toBeUndefined();
  });

  it('monotonically merges overlapping Limited-Time subtasks using newer structure, clamps counters, and re-derives parent completion', () => {
    const deadline1 = '2026-06-20T02:00:00.000Z';
    const deadline2 = '2026-06-21T02:00:00.000Z';
    let base = createInitialState(t0);
    base = addLimitedTimeTask(
      base,
      {
        title: '限时活动阶段一',
        deadlineAt: deadline1,
        subtasks: [
          { title: '签到打卡', completionMode: { type: 'checkbox' } },
          { title: '收集零件', completionMode: { type: 'counter', targetCount: 5 } },
          { title: '击败首领', completionMode: { type: 'counter', targetCount: 3 } },
        ],
      },
      t0,
    );

    const baseTask = getActiveProfile(base).tasks[0] as LimitedTimeTask;
    const [subCheck, subParts, subBoss] = baseTask.subtasks!;

    // Device A (older t1): checks subCheck and increments subParts to 2/5
    let local = toggleSubtaskCompletion(base, baseTask.id, subCheck.id, t1);
    local = adjustSubtaskCounter(local, baseTask.id, subParts.id, 2, t1);

    // Device B (newer t2): edits title/deadline, reorders subBoss before subParts, steps subParts to 4/5 and completes subBoss 3/3
    let remote = adjustSubtaskCounter(base, baseTask.id, subParts.id, 4, t2);
    remote = adjustSubtaskCounter(remote, baseTask.id, subBoss.id, 3, t2);
    remote = updateLimitedTimeTask(
      remote,
      baseTask.id,
      {
        title: '限时活动阶段一（延期）',
        deadlineAt: deadline2,
        subtasks: [
          { id: subBoss.id, title: subBoss.title, completionMode: subBoss.completionMode },
          { id: subCheck.id, title: subCheck.title, completionMode: subCheck.completionMode },
          { id: subParts.id, title: subParts.title, completionMode: subParts.completionMode },
        ],
      },
      t2,
    );

    const merged = safeMergeAppStates(local, remote, tMerge);
    const mergedTask = getActiveProfile(merged).tasks[0] as LimitedTimeTask;

    expect(mergedTask.title).toBe('限时活动阶段一（延期）');
    expect(mergedTask.deadlineAt).toBe(deadline2);
    expect(mergedTask.subtasks?.map((s) => s.id)).toEqual([subBoss.id, subCheck.id, subParts.id]);
    expect(mergedTask.subtasks?.[0]).toMatchObject({
      id: subBoss.id,
      counterValue: 3,
      completed: true,
    });
    expect(mergedTask.subtasks?.[1]).toMatchObject({
      id: subCheck.id,
      completed: true,
      counterValue: 0,
    });
    expect(mergedTask.subtasks?.[2]).toMatchObject({
      id: subParts.id,
      counterValue: 4,
      completed: false,
    });
    expect(mergedTask.completedAt).toBeUndefined();
    expect(mergedTask.completedGameDay).toBeUndefined();

    // Now Device A completes the final remaining step (subParts 5/5) while Device B hasn't seen subCheck yet -> merge completes parent!
    const localFinishedParts = adjustSubtaskCounter(local, baseTask.id, subParts.id, 3, new Date('2026-06-15T05:25:00.000Z'));
    // localFinishedParts: subCheck=true, subParts=5/5(true), subBoss=0/3(false)
    // remote: subCheck=false, subParts=4/5(false), subBoss=3/3(true)
    const mergedAllDone = safeMergeAppStates(localFinishedParts, remote, tMerge);
    const allDoneTask = getActiveProfile(mergedAllDone).tasks[0] as LimitedTimeTask;

    expect(allDoneTask.subtasks?.every((s) => s.completed)).toBe(true);
    expect(allDoneTask.completedAt).toBe(tMerge.toISOString());
    expect(allDoneTask.completedGameDay).toBe('2026-06-15');
    expect(allDoneTask.archivedAt).toBeUndefined();

    // If newer version lowers subParts targetCount from 5 to 3 while older version had 4, counter clamps to 3 & marks complete;
    // if newer version adds a new incomplete subtask to an already completed task, parent completedAt/completedGameDay are cleared!
    const localCompletedAll = toggleSubtaskCompletion(
      toggleSubtaskCompletion(
        toggleSubtaskCompletion(base, baseTask.id, subCheck.id, t1),
        baseTask.id,
        subParts.id,
        t1,
      ),
      baseTask.id,
      subBoss.id,
      t1,
    );
    expect((getActiveProfile(localCompletedAll).tasks[0] as LimitedTimeTask).completedAt).toBeDefined();

    const remoteLowerTargetAndAddedSub = updateLimitedTimeTask(
      remote,
      baseTask.id,
      {
        title: '限时活动阶段一（追加步骤）',
        deadlineAt: deadline2,
        subtasks: [
          { id: subCheck.id, title: subCheck.title, completionMode: subCheck.completionMode },
          {
            id: subParts.id,
            title: subParts.title,
            completionMode: { type: 'counter', targetCount: 3 },
          },
          { title: '新增最终步骤', completionMode: { type: 'checkbox' } },
        ],
      },
      new Date('2026-06-15T05:26:00.000Z'),
    );

    const mergedAddedSub = safeMergeAppStates(localCompletedAll, remoteLowerTargetAndAddedSub, tMerge);
    const addedSubTask = getActiveProfile(mergedAddedSub).tasks[0] as LimitedTimeTask;
    expect(addedSubTask.subtasks).toHaveLength(3);
    expect(addedSubTask.subtasks?.[1]).toMatchObject({
      id: subParts.id,
      counterValue: 3,
      completed: true,
    });
    expect(addedSubTask.subtasks?.[2]).toMatchObject({
      title: '新增最终步骤',
      completed: false,
    });
    expect(addedSubTask.completedAt).toBeUndefined();
    expect(addedSubTask.completedGameDay).toBeUndefined();
  });

  it('preserves restored Limited-Time subtasks across Safe Merge and auto-archives prior-day merged completions on rollover', () => {
    const deadline = '2026-06-20T02:00:00.000Z';
    let base = createInitialState(t0);
    base = addLimitedTimeTask(
      base,
      {
        title: '活动补给',
        deadlineAt: deadline,
        subtasks: [
          { title: '领取补给', completionMode: { type: 'checkbox' } },
          { title: '完成委托', completionMode: { type: 'counter', targetCount: 2 } },
        ],
      },
      t0,
    );
    const taskId = getActiveProfile(base).tasks[0].id;
    const [sub1, sub2] = (getActiveProfile(base).tasks[0] as LimitedTimeTask).subtasks!;

    // Completed on Day 1 (2026-06-15)
    let day1Completed = toggleSubtaskCompletion(base, taskId, sub1.id, t1);
    day1Completed = adjustSubtaskCounter(day1Completed, taskId, sub2.id, 2, t1);

    // Day 2 rollover on Device B archives it
    const day2ArchiveTime = new Date('2026-06-16T03:00:00.000Z');
    const remoteArchived = safeMergeAppStates(day1Completed, day1Completed, day2ArchiveTime);
    expect((getActiveProfile(remoteArchived).tasks[0] as LimitedTimeTask).archivedAt).toBeDefined();

    // Device A restores it AFTER Day 2 archive
    const day2RestoreTime = new Date('2026-06-16T04:00:00.000Z');
    const localRestored = restoreLimitedTimeTask(remoteArchived, taskId, day2RestoreTime);

    for (const merged of [
      safeMergeAppStates(localRestored, remoteArchived, new Date('2026-06-16T04:05:00.000Z')),
      safeMergeAppStates(remoteArchived, localRestored, new Date('2026-06-16T04:05:00.000Z')),
    ]) {
      const task = getActiveProfile(merged).tasks[0] as LimitedTimeTask;
      expect(task.archivedAt).toBeUndefined();
      expect(task.archiveReason).toBeUndefined();
      expect(task.completedAt).toBeUndefined();
      expect(task.completedGameDay).toBeUndefined();
      expect(task.subtasks?.every((s) => !s.completed && s.counterValue === 0)).toBe(true);
    }

    // Conversely, if Device A edited title at t2 (still incomplete) while Device B finished all subtasks on Day 1 (t1),
    // merging on Day 2 preserves Day 1 completion and auto-archives as completed
    const devA = updateLimitedTimeTask(
      toggleSubtaskCompletion(base, taskId, sub1.id, t1),
      taskId,
      { title: '活动补给（更新标题）', deadlineAt: deadline },
      t2,
    );
    const devB = toggleSubtaskCompletion(
      adjustSubtaskCounter(base, taskId, sub2.id, 2, t1),
      taskId,
      sub1.id,
      t1,
    ); // devB has completedAt on 2026-06-15
    const mergedOnDay2 = safeMergeAppStates(devA, devB, day2ArchiveTime);
    const mergedOnDay2Task = getActiveProfile(mergedOnDay2).tasks[0] as LimitedTimeTask;
    expect(mergedOnDay2Task.title).toBe('活动补给（更新标题）');
    expect(mergedOnDay2Task.completedGameDay).toBe('2026-06-15');
    expect(mergedOnDay2Task.archivedAt).toBeDefined();
    expect(mergedOnDay2Task.archiveReason).toBe('completed');
  });

  it('prevents cross-day post-restore resurrection against a pre-archive prior-day completed snapshot while preserving same-day concurrent title edit + completion', () => {
    const deadline = '2026-06-20T02:00:00.000Z';
    let base = createInitialState(t0);
    base = addLimitedTimeTask(
      base,
      {
        title: '战区限时补给',
        deadlineAt: deadline,
        subtasks: [
          { title: '领取补给', completionMode: { type: 'checkbox' } },
          { title: '完成委托', completionMode: { type: 'counter', targetCount: 2 } },
        ],
      },
      t0,
    );
    const taskId = getActiveProfile(base).tasks[0].id;
    const [sub1, sub2] = (getActiveProfile(base).tasks[0] as LimitedTimeTask).subtasks!;

    // (a) Device B holds pre-archive Day 1 completed snapshot (completedGameDay = 2026-06-15, archivedAt = undefined)
    let devBDay1Completed = toggleSubtaskCompletion(base, taskId, sub1.id, t1);
    devBDay1Completed = adjustSubtaskCounter(devBDay1Completed, taskId, sub2.id, 2, t1);
    const devBTask = getActiveProfile(devBDay1Completed).tasks[0] as LimitedTimeTask;
    expect(devBTask.completedGameDay).toBe('2026-06-15');
    expect(devBTask.archivedAt).toBeUndefined();

    // Device A rolls over to Day 2 (auto-archives) and restores the task on Day 2
    const day2Rollover = new Date('2026-06-16T03:00:00.000Z');
    const devAArchived = safeMergeAppStates(devBDay1Completed, devBDay1Completed, day2Rollover);
    const devARestored = restoreLimitedTimeTask(
      devAArchived,
      taskId,
      new Date('2026-06-16T04:00:00.000Z'),
    );

    const day2Merge = new Date('2026-06-16T04:05:00.000Z');
    for (const merged of [
      safeMergeAppStates(devARestored, devBDay1Completed, day2Merge),
      safeMergeAppStates(devBDay1Completed, devARestored, day2Merge),
    ]) {
      const task = getActiveProfile(merged).tasks[0] as LimitedTimeTask;
      expect(task.archivedAt).toBeUndefined();
      expect(task.completedAt).toBeUndefined();
      expect(task.completedGameDay).toBeUndefined();
      expect(task.subtasks?.every((s) => !s.completed && s.counterValue === 0)).toBe(true);
    }

    // (b) Same-day title edit on Device A (newer t2, still zero progress) vs completion on Device B (t1) -> must preserve Device B's completion
    const devASameDayTitleEdit = updateLimitedTimeTask(
      base,
      taskId,
      { title: '战区限时补给（改名）', deadlineAt: deadline },
      t2,
    );
    const mergedSameDay = safeMergeAppStates(devASameDayTitleEdit, devBDay1Completed, tMerge);
    const sameDayTask = getActiveProfile(mergedSameDay).tasks[0] as LimitedTimeTask;
    expect(sameDayTask.title).toBe('战区限时补给（改名）');
    expect(sameDayTask.completedAt).toBe(t1.toISOString());
    expect(sameDayTask.completedGameDay).toBe('2026-06-15');
    expect(sameDayTask.subtasks?.every((s) => s.completed)).toBe(true);
  });

  it('suppresses resurrection of deleted parent tasks and absorbed flat tasks (plus their DailyState keys) via tombstones', () => {
    let base = createInitialState(t0);
    base = addRecurringTask(
      base,
      {
        title: '待删父任务',
        subtasks: [
          { title: '子项一', completionMode: { type: 'checkbox' } },
          { title: '子项二', completionMode: { type: 'counter', targetCount: 3 } },
        ],
      },
      t0,
    );
    base = addRecurringTask(base, { title: '被吸纳扁平任务', completionMode: { type: 'checkbox' } }, t0);
    base = addRecurringTask(base, { title: '保留任务' }, t0);

    const profileId = getActiveProfile(base).id;
    const parentTask = getActiveProfile(base).tasks[0] as RecurringTask;
    const flatTask = getActiveProfile(base).tasks[1] as RecurringTask;
    const [sub1, sub2] = parentTask.subtasks!;

    // Device B (remote) checks off subtasks of parentTask and flatTask in DailyState (without editing task definitions)
    let remote = toggleSubtaskCompletion(base, parentTask.id, sub1.id, t1);
    remote = adjustSubtaskCounter(remote, parentTask.id, sub2.id, 2, t1);
    // Also simulate remote completing the flat task before deletion/absorption sync
    remote = {
      ...remote,
      profiles: remote.profiles.map((p) =>
        p.id === profileId
          ? {
              ...p,
              dailyState: {
                ...p.dailyState,
                completedTaskIds: {
                  ...p.dailyState.completedTaskIds,
                  [flatTask.id]: true,
                },
              },
            }
          : p,
      ),
    };

    // Device A (local) deletes parentTask via deleteTask and records tombstone for absorbed flatTask at t2 > t0
    let local = deleteTask(base, parentTask.id, t2);
    local = deleteTask(local, flatTask.id, t2);

    for (const merged of [
      safeMergeAppStates(local, remote, tMerge),
      safeMergeAppStates(remote, local, tMerge),
    ]) {
      const mergedProfile = getActiveProfile(merged);
      expect(mergedProfile.tasks.map((t) => t.title)).toEqual(['保留任务']);
      expect(mergedProfile.dailyState.completedTaskIds[sub1.id]).toBeUndefined();
      expect(mergedProfile.dailyState.taskCounts[sub2.id]).toBeUndefined();
      expect(mergedProfile.dailyState.completedTaskIds[flatTask.id]).toBeUndefined();
    }
  });

  it('round-trips recurring and limited subtasks in JSON backups and cleanly imports legacy schemaVersion 1 backups without subtasks', () => {
    let state = createInitialState(t0);
    state = addRecurringTask(
      state,
      {
        title: '秘密任务',
        subtasks: [
          { title: '发送秘密任务', completionMode: { type: 'counter', targetCount: 5 } },
          { title: '协助秘密任务', completionMode: { type: 'checkbox' } },
        ],
      },
      t0,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: '限时活动',
        deadlineAt: '2026-06-20T02:00:00.000Z',
        subtasks: [
          { title: '阶段一', completionMode: { type: 'checkbox' } },
          { title: '阶段二', completionMode: { type: 'counter', targetCount: 4 } },
        ],
      },
      t0,
    );

    const recTask = getActiveProfile(state).tasks[0] as RecurringTask;
    const limTask = getActiveProfile(state).tasks[1] as LimitedTimeTask;

    state = adjustSubtaskCounter(state, recTask.id, recTask.subtasks![0].id, 3, t1);
    state = toggleSubtaskCompletion(state, recTask.id, recTask.subtasks![1].id, t1);
    state = toggleSubtaskCompletion(state, limTask.id, limTask.subtasks![0].id, t1);
    state = adjustSubtaskCounter(state, limTask.id, limTask.subtasks![1].id, 2, t1);

    const exportedJson = serializeSyncedState(state);
    const parsed = parseImportedBackup(exportedJson, tMerge);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const p = getActiveProfile(parsed.state);
      const importedRec = p.tasks.find((t) => t.id === recTask.id) as RecurringTask;
      const importedLim = p.tasks.find((t) => t.id === limTask.id) as LimitedTimeTask;
      expect(importedRec.subtasks).toHaveLength(2);
      expect(p.dailyState.taskCounts[recTask.subtasks![0].id]).toBe(3);
      expect(p.dailyState.completedTaskIds[recTask.subtasks![1].id]).toBe(true);
      expect(importedLim.subtasks).toEqual([
        expect.objectContaining({ title: '阶段一', completed: true, counterValue: 0 }),
        expect.objectContaining({ title: '阶段二', completed: false, counterValue: 2 }),
      ]);
    }

    // Legacy schemaVersion: 1 JSON backup created before subtasks existed (zero subtasks fields anywhere)
    const legacyBackup: Record<string, unknown> = {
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
              id: 'task-legacy-rec',
              kind: 'recurring',
              title: '旧版周期任务',
              category: 'daily',
              icon: { kind: 'tactical', badgeId: 'radar' },
              completionMode: { type: 'counter', targetCount: 3 },
              recurrence: { type: 'daily' },
              paused: false,
              order: 0,
              createdAt: '2026-06-15T05:00:00.000Z',
              updatedAt: '2026-06-15T05:00:00.000Z',
            },
            {
              id: 'task-legacy-lim',
              kind: 'limited',
              title: '旧版限时任务',
              category: 'event',
              icon: { kind: 'lucide', iconId: 'gift' },
              completionMode: { type: 'counter', targetCount: 4 },
              deadlineAt: '2026-06-20T02:00:00.000Z',
              counterValue: 2,
              order: 1,
              createdAt: '2026-06-15T05:00:00.000Z',
              updatedAt: '2026-06-15T05:00:00.000Z',
            },
          ],
          goals: [],
          dailyState: {
            gameDay: '2026-06-15',
            completedTaskIds: {},
            taskCounts: { 'task-legacy-rec': 2 },
          },
          history: [],
          updatedAt: '2026-06-15T05:00:00.000Z',
        },
      ],
      taskPool: [],
      customTemplates: [],
      scopedServers: {},
    };

    const legacyResult = parseImportedBackup(JSON.stringify(legacyBackup), tMerge);
    expect(legacyResult.ok).toBe(true);
    if (legacyResult.ok) {
      const p = getActiveProfile(legacyResult.state);
      const legacyRec = p.tasks[0] as RecurringTask;
      const legacyLim = p.tasks[1] as LimitedTimeTask;
      expect('subtasks' in legacyRec).toBe(false);
      expect('subtasks' in legacyLim).toBe(false);
      expect(p.dailyState.taskCounts['task-legacy-rec']).toBe(2);
      expect(legacyLim.counterValue).toBe(2);
    }
  });
});
