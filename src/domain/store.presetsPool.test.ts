import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../test/environment';
import {
  STORAGE_KEY,
  addLimitedTimeTask,
  addRecurringTask,
  adjustSubtaskCounter,
  createProfile,
  getActiveProfile,
  importCustomTemplateToActiveProfile,
  importFromTaskPoolToActiveProfile,
  loadState,
  saveProfileAsCustomTemplate,
  saveState,
  toggleSubtaskCompletion,
  updateLimitedTimeTask,
  updateRecurringTask,
  updateTaskPoolItem,
} from './store';

describe('Store — Subtask Bundles in Shared Task Pool, Custom Templates & Hydration', () => {
  it('captures Recurring and Limited-Time parent+subtask bundles into Task Pool without runtime IDs or progress, and respects opt-out', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');
    const later = new Date('2026-06-15T06:00:00.000Z');
    let state = loadState(storage, now);

    state = addRecurringTask(
      state,
      {
        title: '联盟总动员',
        category: 'alliance',
        subtasks: [
          {
            title: '采集任务',
            notes: '优先金矿',
            completionMode: { type: 'counter', targetCount: 3 },
          },
          {
            title: '联盟帮助',
            completionMode: { type: 'checkbox' },
          },
        ],
      },
      now,
    );

    state = addLimitedTimeTask(
      state,
      {
        title: '周年庆典挑战',
        deadlineAt: '2026-06-20T02:00:00.000Z',
        subtasks: [
          {
            title: '登录领奖',
            completionMode: { type: 'checkbox' },
            seedProgress: { completed: true },
          },
          {
            title: '击败首领',
            completionMode: { type: 'counter', targetCount: 5 },
            seedProgress: { counterValue: 2 },
          },
        ],
      },
      now,
    );

    state = addRecurringTask(
      state,
      {
        title: '仅主号子任务清单',
        captureToTaskPool: false,
        subtasks: [{ title: '私密步骤', completionMode: { type: 'checkbox' } }],
      },
      now,
    );

    // Upsert existing signature with updated subtasks
    state = addRecurringTask(
      state,
      {
        title: '联盟总动员',
        category: 'alliance',
        subtasks: [
          {
            title: '采集任务（新版）',
            completionMode: { type: 'counter', targetCount: 4 },
          },
        ],
      },
      later,
    );

    expect(state.taskPool).toHaveLength(2);
    const recurringPool = state.taskPool.find((i) => i.kind === 'recurring')!;
    const limitedPool = state.taskPool.find((i) => i.kind === 'limited')!;

    expect(recurringPool.subtasks).toEqual([
      {
        title: '采集任务（新版）',
        completionMode: { type: 'counter', targetCount: 4 },
      },
    ]);
    expect(limitedPool.subtasks).toEqual([
      { title: '登录领奖', completionMode: { type: 'checkbox' } },
      { title: '击败首领', completionMode: { type: 'counter', targetCount: 5 } },
    ]);
    // Ensure no runtime id/progress fields leaked into TaskPoolItem subtasks
    for (const sub of [...(recurringPool.subtasks ?? []), ...(limitedPool.subtasks ?? [])]) {
      expect('id' in sub).toBe(false);
      expect('completed' in sub).toBe(false);
      expect('counterValue' in sub).toBe(false);
    }
  });

  it('updates subtasks on Task Pool entries (including reverting to flat) via updateTaskPoolItem without mutating Profile copies, and imports fresh zero-progress copies across Profiles', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');
    const later = new Date('2026-06-15T06:00:00.000Z');
    let state = loadState(storage, now);

    // Main Profile creates recurring and limited bundled tasks and makes progress
    state = addRecurringTask(
      state,
      {
        title: '日常双雄',
        subtasks: [
          { title: '子项A', completionMode: { type: 'checkbox' } },
          { title: '子项B', completionMode: { type: 'counter', targetCount: 3 } },
        ],
      },
      now,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: '限时多阶段活动',
        deadlineAt: '2026-06-20T02:00:00.000Z',
        subtasks: [
          { title: '阶段一', completionMode: { type: 'checkbox' } },
          { title: '阶段二', completionMode: { type: 'counter', targetCount: 2 } },
        ],
      },
      now,
    );

    const mainRecurring = getActiveProfile(state).tasks.find((t) => t.kind === 'recurring')!;
    const mainLimited = getActiveProfile(state).tasks.find((t) => t.kind === 'limited')!;
    state = toggleSubtaskCompletion(state, mainRecurring.id, mainRecurring.subtasks![0].id, now);
    state = adjustSubtaskCounter(state, mainRecurring.id, mainRecurring.subtasks![1].id, 2, now);
    state = toggleSubtaskCompletion(state, mainLimited.id, mainLimited.subtasks![0].id, now);

    const recurringPoolId = state.taskPool.find((i) => i.kind === 'recurring')!.id;
    const limitedPoolId = state.taskPool.find((i) => i.kind === 'limited')!.id;

    // Edit pooled recurring entry: reorder/edit subtasks
    state = updateTaskPoolItem(
      state,
      recurringPoolId,
      {
        title: '日常双雄（池更新）',
        subtasks: [
          { title: '新子项1', notes: '备注1', completionMode: { type: 'counter', targetCount: 5 } },
          { title: '新子项2', completionMode: { type: 'checkbox' } },
        ],
      },
      later,
    );
    // Edit pooled limited entry: clear subtasks -> reverts to flat in pool
    state = updateTaskPoolItem(
      state,
      limitedPoolId,
      {
        title: '限时多阶段活动（扁平化）',
        deadlineAt: '2026-06-20T02:00:00.000Z',
        completionMode: { type: 'counter', targetCount: 6 },
        subtasks: [],
      },
      later,
    );

    const updatedRecurringPool = state.taskPool.find((i) => i.id === recurringPoolId)!;
    const updatedLimitedPool = state.taskPool.find((i) => i.id === limitedPoolId)!;
    expect(updatedRecurringPool.subtasks).toEqual([
      { title: '新子项1', notes: '备注1', completionMode: { type: 'counter', targetCount: 5 } },
      { title: '新子项2', completionMode: { type: 'checkbox' } },
    ]);
    expect(updatedLimitedPool.subtasks).toBeUndefined();

    // Main Profile's original tasks and progress must remain untouched
    const mainProfile = getActiveProfile(state);
    const mainRecAfter = mainProfile.tasks.find((t) => t.id === mainRecurring.id)!;
    const mainLimAfter = mainProfile.tasks.find((t) => t.id === mainLimited.id)!;
    expect(mainRecAfter.title).toBe('日常双雄');
    expect(mainRecAfter.subtasks?.map((s) => s.title)).toEqual(['子项A', '子项B']);
    expect(mainLimAfter.subtasks?.map((s) => s.title)).toEqual(['阶段一', '阶段二']);

    // Create Alt Profile and import the updated recurring pool item + add another bundled limited item
    state = createProfile(
      state,
      { name: '二服副号', avatar: { kind: 'preset', presetId: 'radar' } },
      later,
    );
    state = importFromTaskPoolToActiveProfile(state, [recurringPoolId], later);

    const altProfile = getActiveProfile(state);
    expect(altProfile.tasks).toHaveLength(1);
    const importedRec = altProfile.tasks[0];
    expect(importedRec.id).not.toBe(mainRecurring.id);
    expect(importedRec.title).toBe('日常双雄（池更新）');
    expect(importedRec.subtasks).toHaveLength(2);
    expect(importedRec.subtasks?.every((s) => s.id.startsWith('sub_'))).toBe(true);
    expect(altProfile.dailyState.completedTaskIds).toEqual({});
    expect(altProfile.dailyState.taskCounts).toEqual({});
  });

  it('preserves Recurring and Limited-Time subtasks across Custom Template save, selective import with fresh IDs & zero progress, and persistence', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');
    let state = loadState(storage, now);

    state = addRecurringTask(
      state,
      {
        title: '模板周期主任务',
        subtasks: [
          { title: '周期子项一', completionMode: { type: 'counter', targetCount: 4 } },
          { title: '周期子项二', completionMode: { type: 'checkbox' } },
        ],
      },
      now,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: '模板限时主任务',
        deadlineAt: '2026-06-22T02:00:00.000Z',
        subtasks: [
          { title: '限时子项一', completionMode: { type: 'checkbox' } },
          { title: '限时子项二', completionMode: { type: 'counter', targetCount: 3 } },
        ],
      },
      now,
    );

    const mainTasks = getActiveProfile(state).tasks;
    // Complete partial progress on Main Profile before saving template
    state = toggleSubtaskCompletion(state, mainTasks[0].id, mainTasks[0].subtasks![1].id, now);
    state = adjustSubtaskCounter(state, mainTasks[1].id, mainTasks[1].subtasks![1].id, 2, now);

    state = saveProfileAsCustomTemplate(state, { name: '含子任务套装' }, now);
    const tpl = state.customTemplates[0];
    expect(tpl.tasks).toHaveLength(2);
    expect(tpl.tasks[0].subtasks).toEqual([
      { title: '周期子项一', completionMode: { type: 'counter', targetCount: 4 } },
      { title: '周期子项二', completionMode: { type: 'checkbox' } },
    ]);
    expect(tpl.tasks[1].subtasks).toEqual([
      { title: '限时子项一', completionMode: { type: 'checkbox' } },
      { title: '限时子项二', completionMode: { type: 'counter', targetCount: 3 } },
    ]);

    // Switch to Alt Profile and import both tasks from Custom Template
    state = createProfile(
      state,
      { name: '三服新号', avatar: { kind: 'preset', presetId: 'tank' } },
      now,
    );
    state = importCustomTemplateToActiveProfile(state, tpl.id, [0, 1], now);

    const altProfile = getActiveProfile(state);
    expect(altProfile.tasks).toHaveLength(2);
    const [altRec, altLim] = altProfile.tasks;

    expect(altRec.id).not.toBe(mainTasks[0].id);
    expect(altRec.subtasks?.every((s) => s.id.startsWith('sub_'))).toBe(true);
    const mainRecSubIds = new Set(mainTasks[0].subtasks!.map((s) => s.id));
    expect(altRec.subtasks?.every((s) => !mainRecSubIds.has(s.id))).toBe(true);
    expect(altProfile.dailyState.completedTaskIds).toEqual({});
    expect(altProfile.dailyState.taskCounts).toEqual({});

    expect(altLim.id).not.toBe(mainTasks[1].id);
    expect(altLim.kind).toBe('limited');
    if (altLim.kind === 'limited') {
      expect(altLim.subtasks).toHaveLength(2);
      expect(altLim.subtasks?.every((s) => s.id.startsWith('sub_'))).toBe(true);
      expect(altLim.subtasks?.every((s) => s.completed === false && s.counterValue === 0)).toBe(
        true,
      );
    }

    // Round-trip save & reload
    saveState(storage, state);
    const reloaded = loadState(storage, now);
    expect(reloaded.customTemplates[0].tasks[0].subtasks).toHaveLength(2);
    expect(reloaded.customTemplates[0].tasks[1].subtasks).toHaveLength(2);
  });

  it('sanitizes malformed blueprint subtasks in taskPool and customTemplates on hydration while leaving existing flat Profile tasks untouched', () => {
    const rawState = {
      schemaVersion: 1,
      updatedAt: '2026-06-15T05:00:00.000Z',
      activeProfileId: 'profile-default',
      settings: { theme: 'dark', resetOffsetMinutes: 0, cycleAnchorWeekStart: '2026-01-05' },
      profiles: [
        {
          id: 'profile-default',
          name: '主号指挥官',
          tasks: [
            {
              id: 't1',
              kind: 'recurring',
              title: 'Secret Tasks',
              category: 'daily',
              icon: { kind: 'tactical', badgeId: 'secret-task' },
              completionMode: { type: 'counter', targetCount: 5 },
              recurrence: { type: 'daily' },
              paused: false,
              order: 0,
              createdAt: '2026-06-15T05:00:00.000Z',
              updatedAt: '2026-06-15T05:00:00.000Z',
            },
          ],
          goals: [],
          dailyState: { gameDay: '2026-06-15', completedTaskIds: {}, taskCounts: {} },
          history: [],
          updatedAt: '2026-06-15T05:00:00.000Z',
        },
      ],
      taskPool: [
        {
          id: 'pool-bad-subs',
          kind: 'recurring',
          title: 'Truck Dispatch',
          category: 'daily',
          icon: { kind: 'tactical', badgeId: 'truck' },
          completionMode: { type: 'checkbox' },
          subtasks: [
            { title: '   ', completionMode: { type: 'checkbox' } },
            {
              title: '  派遣  ',
              notes: '  备注  ',
              completionMode: { type: 'counter', targetCount: 5000 },
            },
          ],
          recurrence: { type: 'daily' },
          createdAt: '2026-06-15T05:00:00.000Z',
          updatedAt: '2026-06-15T05:00:00.000Z',
        },
        {
          id: 'pool-empty-subs',
          kind: 'recurring',
          title: '空子任务池条目',
          category: 'daily',
          icon: { kind: 'tactical', badgeId: 'radar' },
          completionMode: { type: 'checkbox' },
          subtasks: [{ title: '', completionMode: { type: 'checkbox' } }],
          recurrence: { type: 'daily' },
          createdAt: '2026-06-15T05:00:00.000Z',
          updatedAt: '2026-06-15T05:00:00.000Z',
        },
      ],
      customTemplates: [
        {
          id: 'tpl-1',
          name: '清洗测试模板',
          tasks: [
            {
              kind: 'limited',
              title: '限时测试',
              category: 'event',
              icon: { kind: 'tactical', badgeId: 'shiny-star' },
              completionMode: { type: 'checkbox' },
              subtasks: [{ title: '  ', completionMode: { type: 'checkbox' } }],
              deadlineAt: '2026-06-20T02:00:00.000Z',
            },
          ],
          createdAt: '2026-06-15T05:00:00.000Z',
          updatedAt: '2026-06-15T05:00:00.000Z',
        },
      ],
      scopedServers: {},
    };

    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify(rawState),
    });
    const loaded = loadState(storage, new Date('2026-06-15T05:00:00.000Z'));

    // Existing flat profile task stays flat (migrated title, no forced subtasks added)
    expect(loaded.profiles[0].tasks[0].title).toBe('秘密任务');
    expect(loaded.profiles[0].tasks[0].subtasks).toBeUndefined();

    // Pool entry subtasks sanitized cleanly & empty subtasks omitted
    expect(loaded.taskPool[0].title).toBe('军用卡车派遣');
    expect(loaded.taskPool[0].subtasks).toEqual([
      {
        title: '派遣',
        notes: '备注',
        completionMode: { type: 'counter', targetCount: 999 },
      },
    ]);
    expect(loaded.taskPool[1].subtasks).toBeUndefined();
    expect(loaded.customTemplates[0].tasks[0].subtasks).toBeUndefined();
  });

  it('upserts updated parent+subtasks bundle into Task Pool when captureToTaskPool is true on update, and leaves Task Pool untouched when omitted/false', () => {
    const storage = createMemoryStorage();
    const t0 = new Date('2026-06-15T05:00:00.000Z');
    const t1 = new Date('2026-06-15T05:10:00.000Z');
    const t2 = new Date('2026-06-15T05:20:00.000Z');
    let state = loadState(storage, t0);

    // Create flat recurring and limited tasks opted out of pool initially, plus a second flat recurring task to absorb
    state = addRecurringTask(
      state,
      {
        title: '战区备忘',
        captureToTaskPool: false,
        completionMode: { type: 'counter', targetCount: 3 },
      },
      t0,
    );
    state = addRecurringTask(
      state,
      {
        title: '待吸纳步骤',
        captureToTaskPool: false,
        completionMode: { type: 'checkbox' },
      },
      t0,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: '限时特训',
        deadlineAt: '2026-06-20T02:00:00.000Z',
        captureToTaskPool: false,
      },
      t0,
    );
    expect(state.taskPool).toHaveLength(0);

    const [recTask, absorbTarget, limTask] = getActiveProfile(state).tasks;

    // 1. Update recurring task WITHOUT captureToTaskPool -> Task Pool must remain empty
    state = updateRecurringTask(
      state,
      recTask.id,
      {
        title: '战区备忘',
        subtasks: [{ title: '初始步骤', completionMode: { type: 'checkbox' } }],
      },
      t1,
    );
    // Update limited task with captureToTaskPool: false -> Task Pool must remain empty
    state = updateLimitedTimeTask(
      state,
      limTask.id,
      {
        title: '限时特训',
        deadlineAt: '2026-06-20T02:00:00.000Z',
        captureToTaskPool: false,
        subtasks: [{ title: '阶段一', completionMode: { type: 'checkbox' } }],
      },
      t1,
    );
    expect(state.taskPool).toHaveLength(0);

    // 2. Update recurring task WITH captureToTaskPool: true (editing subtasks + absorbing flat task) -> captured into Task Pool
    state = updateRecurringTask(
      state,
      recTask.id,
      {
        title: '战区备忘',
        captureToTaskPool: true,
        subtasks: [
          {
            id: getActiveProfile(state).tasks[0].subtasks![0].id,
            title: '初始步骤（已改）',
            completionMode: { type: 'counter', targetCount: 4 },
          },
        ],
        absorbTaskIds: [absorbTarget.id],
      },
      t2,
    );
    // Update limited task WITH captureToTaskPool: true -> captured into Task Pool
    state = updateLimitedTimeTask(
      state,
      limTask.id,
      {
        title: '限时特训',
        deadlineAt: '2026-06-20T02:00:00.000Z',
        captureToTaskPool: true,
        subtasks: [
          { title: '阶段一', completionMode: { type: 'checkbox' } },
          { title: '阶段二', completionMode: { type: 'counter', targetCount: 5 } },
        ],
      },
      t2,
    );

    expect(state.taskPool).toHaveLength(2);
    const recPool = state.taskPool.find((i) => i.kind === 'recurring')!;
    const limPool = state.taskPool.find((i) => i.kind === 'limited')!;
    expect(recPool.subtasks).toEqual([
      { title: '初始步骤（已改）', completionMode: { type: 'counter', targetCount: 4 } },
      { title: '待吸纳步骤', completionMode: { type: 'checkbox' } },
    ]);
    expect(limPool.subtasks).toEqual([
      { title: '阶段一', completionMode: { type: 'checkbox' } },
      { title: '阶段二', completionMode: { type: 'counter', targetCount: 5 } },
    ]);
  });
});
