import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../test/environment';
import {
  BUILTIN_LAST_WAR_PRESETS,
  BUILTIN_PRESET_GROUPS,
  getPresetsByGroup,
  presetItemToTaskDefinition,
} from './presets';
import { matchesRecurrenceRule } from './schedule';
import {
  STORAGE_KEY,
  addLimitedTimeTask,
  addRecurringTask,
  createProfile,
  deleteCustomTemplate,
  deleteTask,
  deleteTaskPoolItem,
  getActiveProfile,
  importCustomTemplateToActiveProfile,
  importFromTaskPoolToActiveProfile,
  importPresetsToActiveProfile,
  loadState,
  saveProfileAsCustomTemplate,
  saveState,
  switchActiveProfile,
  toggleTaskCompletion,
  updateLimitedTimeTask,
  updateRecurringTask,
  updateTaskPoolItem,
} from './store';

describe('Built-in Last War: Survival Preset Template Pack', () => {
  it('contains the exact curated 11 Daily and 11 Periodic/Weekly/Monthly tasks (with Secret Tasks and Military Trucks bundled with subtasks) and excludes Free Recruit, Alliance Help/Likes, and Desert Storm', () => {
    expect(BUILTIN_PRESET_GROUPS.map((g) => g.id)).toEqual(['daily', 'periodic']);

    const dailyPresets = getPresetsByGroup('daily');
    const periodicPresets = getPresetsByGroup('periodic');

    expect(dailyPresets.map((item) => item.title)).toEqual([
      '秘密任务',
      '军用卡车',
      '雷达任务',
      '联盟科技捐献',
      'VIP 宝箱与每日商店',
      '水晶首领',
      '代号首领',
      '掠夺资源',
      '活动商店',
      '免费体力（2次）',
      '末日行者',
    ]);
    expect(dailyPresets).toHaveLength(11);

    expect(periodicPresets.map((item) => item.title)).toEqual([
      '联盟对决（VS 每日主题）',
      '元帅守卫',
      '丧尸入侵',
      '将军试炼',
      '狂暴首领',
      '末日降临',
      '风暴竞技场',
      '3v3 乱斗',
      'VIP 钻石商店',
      '联盟与战役商店',
      '荣耀商店',
    ]);
    expect(periodicPresets).toHaveLength(11);
    expect(BUILTIN_LAST_WAR_PRESETS).toHaveLength(22);

    // Every preset id must be unique
    const uniqueIds = new Set(BUILTIN_LAST_WAR_PRESETS.map((item) => item.id));
    expect(uniqueIds.size).toBe(BUILTIN_LAST_WAR_PRESETS.length);

    // Explicitly excluded activities must never appear in titles or notes
    const allText = BUILTIN_LAST_WAR_PRESETS.map(
      (item) => `${item.title} ${item.notes ?? ''}`.toLowerCase(),
    ).join('\n');
    expect(allText).not.toContain('free recruit');
    expect(allText).not.toContain('免费招募');
    expect(allText).not.toContain('alliance help');
    expect(allText).not.toContain('点赞');
    expect(allText).not.toContain('desert storm');
    expect(allText).not.toContain('沙漠风暴');
  });

  it('assigns accurate Counter Task targets, categories, icons, and Game Day recurrence rules for every curated item', () => {
    const byTitle = new Map(
      BUILTIN_LAST_WAR_PRESETS.map((item) => [item.title, item]),
    );

    // Bundled Subtask presets (Secret Tasks & Military Trucks) and Counter Task targets
    expect(byTitle.get('秘密任务')?.subtasks).toEqual([
      {
        title: '发送秘密任务',
        notes: '优先刷金',
        completionMode: { type: 'counter', targetCount: 5 },
      },
      {
        title: '协助秘密任务',
        completionMode: { type: 'checkbox' },
      },
      {
        title: '抢夺秘密任务',
        notes: '结合今日闪亮任务服务器',
        completionMode: { type: 'counter', targetCount: 4 },
      },
    ]);
    expect(byTitle.get('军用卡车')?.subtasks).toEqual([
      {
        title: '派遣军用卡车',
        completionMode: { type: 'counter', targetCount: 4 },
      },
      {
        title: '掠夺卡车',
        completionMode: { type: 'counter', targetCount: 4 },
      },
    ]);
    expect(byTitle.get('免费体力（2次）')?.completionMode).toEqual({
      type: 'counter',
      targetCount: 2,
    });
    expect(byTitle.get('雷达任务')?.completionMode).toEqual({
      type: 'checkbox',
    });
    expect(byTitle.get('雷达任务')?.subtasks).toBeUndefined();

    // Recurrence schedule verification against concrete Game Days
    // Anchor Monday = 2026-01-05 (Week 1)
    const anchor = '2026-01-05';

    // VS Daily Theme: Mon–Sat (active Mon 2026-01-05 .. Sat 2026-01-10, inactive Sun 2026-01-11)
    const vsRule = byTitle.get('联盟对决（VS 每日主题）')!.recurrence;
    expect(matchesRecurrenceRule(vsRule, '2026-01-05', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(vsRule, '2026-01-10', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(vsRule, '2026-01-11', { cycleAnchorWeekStart: anchor })).toBe(false);

    // Marshall's Guard: every 2 days
    const marshallRule = byTitle.get('元帅守卫')!.recurrence;
    expect(marshallRule.type).toBe('everyNDays');
    if (marshallRule.type === 'everyNDays') {
      expect(marshallRule.intervalDays).toBe(2);
    }
    expect(matchesRecurrenceRule(marshallRule, '2026-01-05')).toBe(true);
    expect(matchesRecurrenceRule(marshallRule, '2026-01-06')).toBe(false);
    expect(matchesRecurrenceRule(marshallRule, '2026-01-07')).toBe(true);

    // Bi-weekly alternating Wed–Fri: Zombie Invasion (Week 1) vs General's Trial (Week 2)
    const zombieRule = byTitle.get('丧尸入侵')!.recurrence;
    const generalRule = byTitle.get('将军试炼')!.recurrence;
    // Week 1 Wed–Fri: 2026-01-07..09; Tue 2026-01-06 & Sat 2026-01-10 excluded
    expect(matchesRecurrenceRule(zombieRule, '2026-01-06', { cycleAnchorWeekStart: anchor })).toBe(false);
    expect(matchesRecurrenceRule(zombieRule, '2026-01-07', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(zombieRule, '2026-01-09', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(zombieRule, '2026-01-10', { cycleAnchorWeekStart: anchor })).toBe(false);
    expect(matchesRecurrenceRule(generalRule, '2026-01-07', { cycleAnchorWeekStart: anchor })).toBe(false);
    // Week 2 Wed–Fri: 2026-01-14..16
    expect(matchesRecurrenceRule(zombieRule, '2026-01-14', { cycleAnchorWeekStart: anchor })).toBe(false);
    expect(matchesRecurrenceRule(generalRule, '2026-01-14', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(generalRule, '2026-01-16', { cycleAnchorWeekStart: anchor })).toBe(true);

    // Bi-weekly alternating Sun: Rampage Bosses (Week 1 Sun 2026-01-11) vs Doomsday (Week 2 Sun 2026-01-18)
    const rampageRule = byTitle.get('狂暴首领')!.recurrence;
    const doomsdayRule = byTitle.get('末日降临')!.recurrence;
    expect(matchesRecurrenceRule(rampageRule, '2026-01-11', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(doomsdayRule, '2026-01-11', { cycleAnchorWeekStart: anchor })).toBe(false);
    expect(matchesRecurrenceRule(rampageRule, '2026-01-18', { cycleAnchorWeekStart: anchor })).toBe(false);
    expect(matchesRecurrenceRule(doomsdayRule, '2026-01-18', { cycleAnchorWeekStart: anchor })).toBe(true);

    // 3-week cycle: Storm Arena (Week 1) vs 3v3 Brawl (Weeks 2–3)
    const stormRule = byTitle.get('风暴竞技场')!.recurrence;
    const brawlRule = byTitle.get('3v3 乱斗')!.recurrence;
    // Week 1: 2026-01-05, Week 2: 2026-01-12, Week 3: 2026-01-19, Week 4 (back to 1): 2026-01-26
    expect(matchesRecurrenceRule(stormRule, '2026-01-05', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(brawlRule, '2026-01-05', { cycleAnchorWeekStart: anchor })).toBe(false);
    expect(matchesRecurrenceRule(stormRule, '2026-01-12', { cycleAnchorWeekStart: anchor })).toBe(false);
    expect(matchesRecurrenceRule(brawlRule, '2026-01-12', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(brawlRule, '2026-01-19', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(stormRule, '2026-01-26', { cycleAnchorWeekStart: anchor })).toBe(true);

    // Weekly Sun stores
    const vipStoreRule = byTitle.get('VIP 钻石商店')!.recurrence;
    const allianceStoreRule = byTitle.get('联盟与战役商店')!.recurrence;
    expect(matchesRecurrenceRule(vipStoreRule, '2026-01-11')).toBe(true);
    expect(matchesRecurrenceRule(vipStoreRule, '2026-01-10')).toBe(false);
    expect(matchesRecurrenceRule(allianceStoreRule, '2026-01-11')).toBe(true);
    expect(matchesRecurrenceRule(allianceStoreRule, '2026-01-12')).toBe(false);

    // Honor Store: last day of month (handles 28/29/30/31)
    const honorRule = byTitle.get('荣耀商店')!.recurrence;
    expect(matchesRecurrenceRule(honorRule, '2026-02-28')).toBe(true);
    expect(matchesRecurrenceRule(honorRule, '2028-02-28')).toBe(false);
    expect(matchesRecurrenceRule(honorRule, '2028-02-29')).toBe(true);
    expect(matchesRecurrenceRule(honorRule, '2026-04-30')).toBe(true);
    expect(matchesRecurrenceRule(honorRule, '2026-01-31')).toBe(true);

    // Converts cleanly to an independent TemplateTaskDefinition (preserving subtasks when present)
    const converted = presetItemToTaskDefinition(byTitle.get('秘密任务')!);
    expect(converted.kind).toBe('recurring');
    expect(converted.title).toBe('秘密任务');
    expect(converted.subtasks).toEqual([
      {
        title: '发送秘密任务',
        notes: '优先刷金',
        completionMode: { type: 'counter', targetCount: 5 },
      },
      {
        title: '协助秘密任务',
        completionMode: { type: 'checkbox' },
      },
      {
        title: '抢夺秘密任务',
        notes: '结合今日闪亮任务服务器',
        completionMode: { type: 'counter', targetCount: 4 },
      },
    ]);
    const convertedFlat = presetItemToTaskDefinition(byTitle.get('雷达任务')!);
    expect(convertedFlat.subtasks).toBeUndefined();
  });
});

describe('Store — Preset Import, Custom Templates & Shared Task Pool', () => {
  it('imports selected built-in presets into the active Profile as independent copies with fresh IDs without polluting other Profiles', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');
    let state = loadState(storage, now);
    const mainId = getActiveProfile(state).id;

    state = importPresetsToActiveProfile(
      state,
      ['preset-secret-tasks', 'preset-honor-store', 'preset-3v3-brawl'],
      now,
    );

    const mainTasks = getActiveProfile(state).tasks;
    expect(mainTasks).toHaveLength(3);
    expect(mainTasks.map((t) => t.title)).toEqual([
      '秘密任务',
      '3v3 乱斗',
      '荣耀商店',
    ]);
    expect(mainTasks[0].subtasks).toHaveLength(3);
    expect(mainTasks[0].subtasks?.map((s) => s.title)).toEqual([
      '发送秘密任务',
      '协助秘密任务',
      '抢夺秘密任务',
    ]);
    expect(mainTasks[0].subtasks?.every((s) => s.id.startsWith('sub_'))).toBe(true);
    expect(getActiveProfile(state).dailyState.completedTaskIds).toEqual({});
    expect(getActiveProfile(state).dailyState.taskCounts).toEqual({});
    expect(mainTasks[2].kind === 'recurring' && mainTasks[2].recurrence).toEqual({
      type: 'lastDayOfMonth',
    });

    // Create alt Profile and import same presets -> must get fresh distinct parent and subtask IDs
    state = createProfile(
      state,
      { name: '二服小号', homeServerId: 205, avatar: { kind: 'preset', presetId: 'tank' } },
      now,
    );
    state = importPresetsToActiveProfile(state, ['preset-secret-tasks'], now);

    const altTask = getActiveProfile(state).tasks[0];
    const mainSecret = state.profiles.find((p) => p.id === mainId)!.tasks[0];
    expect(altTask.id).not.toBe(mainSecret.id);
    const mainSubIds = new Set(mainSecret.subtasks?.map((s) => s.id) ?? []);
    expect(altTask.subtasks?.every((s) => !mainSubIds.has(s.id))).toBe(true);

    // Mutating alt's Secret Tasks and subtasks never affects main's Secret Tasks
    state = updateRecurringTask(
      state,
      altTask.id,
      {
        title: '秘密任务（小号）',
        subtasks: [{ title: '只做发送', completionMode: { type: 'counter', targetCount: 3 } }],
      },
      now,
    );
    const mainSecretAfter = state.profiles.find((p) => p.id === mainId)!.tasks[0];
    expect(mainSecretAfter.title).toBe('秘密任务');
    expect(mainSecretAfter.subtasks).toHaveLength(3);
    expect(mainSecretAfter.subtasks?.[0].completionMode).toEqual({
      type: 'counter',
      targetCount: 5,
    });
  });

  it('saves any Profile tasks as a named Custom Template, selectively imports into another Profile as independent copies, and deletes templates cleanly', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');
    let state = loadState(storage, now);

    state = addRecurringTask(
      state,
      {
        title: '秘密任务',
        category: 'daily',
        completionMode: { type: 'counter', targetCount: 5 },
      },
      now,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: '端午商店兑换',
        category: 'event',
        deadlineAt: '2026-06-20T02:00:00.000Z',
      },
      now,
    );

    // Save Main Profile's lineup as custom template
    state = saveProfileAsCustomTemplate(
      state,
      { name: '主号日常套装', description: '含日常+节日活动' },
      now,
    );
    expect(state.customTemplates).toHaveLength(1);
    const tpl = state.customTemplates[0];
    expect(tpl.name).toBe('主号日常套装');
    expect(tpl.description).toBe('含日常+节日活动');
    expect(tpl.tasks).toHaveLength(2);

    // Switch to a new Profile and selectively import ONLY index 0 (秘密任务)
    state = createProfile(
      state,
      { name: '三服农田', homeServerId: 303, avatar: { kind: 'preset', presetId: 'radar' } },
      now,
    );
    state = importCustomTemplateToActiveProfile(state, tpl.id, [0], now);

    const altProfile = getActiveProfile(state);
    expect(altProfile.tasks).toHaveLength(1);
    expect(altProfile.tasks[0].title).toBe('秘密任务');
    expect(altProfile.tasks[0].completionMode).toEqual({ type: 'counter', targetCount: 5 });

    // Deleting custom template never removes tasks already imported into Profiles
    state = deleteCustomTemplate(state, tpl.id, now);
    expect(state.customTemplates).toHaveLength(0);
    expect(getActiveProfile(state).tasks).toHaveLength(1);

    // Persist and reload cleanly
    saveState(storage, state);
    const reloaded = loadState(storage, now);
    expect(reloaded.customTemplates).toEqual([]);
    expect(getActiveProfile(reloaded).tasks[0].title).toBe('秘密任务');
  });

  it('excludes archived and already-expired Limited-Time Event Tasks when saving a Custom Template', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');
    let state = loadState(storage, now);

    state = addRecurringTask(state, { title: 'Secret Tasks' }, now);
    state = addLimitedTimeTask(
      state,
      {
        title: '进行中限时活动',
        deadlineAt: '2026-06-20T02:00:00.000Z',
      },
      now,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: '已完成归档活动',
        deadlineAt: '2026-06-20T02:00:00.000Z',
      },
      now,
    );
    state = addLimitedTimeTask(
      state,
      {
        title: '已过期活动',
        deadlineAt: '2026-06-15T06:00:00.000Z',
      },
      now,
    );

    const completedLimited = getActiveProfile(state).tasks.find(
      (t) => t.title === '已完成归档活动',
    )!;
    // Complete and archive one limited task
    state = toggleTaskCompletion(state, completedLimited.id, now);

    // Advance past the expired task's deadline (06:00Z -> 07:00Z)
    const saveTime = new Date('2026-06-15T07:00:00.000Z');
    state = saveProfileAsCustomTemplate(
      state,
      { name: '有效任务模板' },
      saveTime,
    );

    expect(state.customTemplates).toHaveLength(1);
    expect(state.customTemplates[0].tasks.map((t) => t.title)).toEqual([
      'Secret Tasks',
      '进行中限时活动',
    ]);
  });

  it('auto-captures new Recurring and Limited-Time tasks into shared Task Pool with deduplication and opt-out, and guarantees cross-Profile & Task Pool isolation', () => {
    const storage = createMemoryStorage();
    const now = new Date('2026-06-15T05:00:00.000Z');
    const later = new Date('2026-06-15T06:00:00.000Z');
    let state = loadState(storage, now);
    const mainId = getActiveProfile(state).id;

    // 1. Creating a Recurring Task auto-captures into taskPool
    state = addRecurringTask(
      state,
      {
        title: 'Alliance Duel Prep',
        notes: '准备加速道具',
        category: 'alliance',
        completionMode: { type: 'counter', targetCount: 3 },
      },
      now,
    );
    // 2. Creating a Limited-Time Event Task auto-captures into taskPool
    state = addLimitedTimeTask(
      state,
      {
        title: '夏日补给冲刺',
        notes: '限时兑换皮肤券',
        deadlineAt: '2026-06-18T02:00:00.000Z',
      },
      now,
    );
    // 3. Opt-out task (captureToTaskPool: false) does NOT enter taskPool
    state = addRecurringTask(
      state,
      {
        title: '主号专属一次性提醒',
        captureToTaskPool: false,
      },
      now,
    );
    // 4. Creating a duplicate (case-insensitive same kind + title) upserts existing pool entry instead of duplicating
    state = addRecurringTask(
      state,
      {
        title: 'alliance duel prep',
        notes: '更新后的备战说明',
        category: 'alliance',
        completionMode: { type: 'counter', targetCount: 4 },
      },
      later,
    );

    expect(state.taskPool).toHaveLength(2);
    const recurringPoolItem = state.taskPool.find((item) => item.kind === 'recurring')!;
    const limitedPoolItem = state.taskPool.find((item) => item.kind === 'limited')!;
    expect(recurringPoolItem.notes).toBe('更新后的备战说明');
    expect(recurringPoolItem.completionMode).toEqual({ type: 'counter', targetCount: 4 });
    expect(limitedPoolItem.title).toBe('夏日补给冲刺');

    // Switch to Alt Profile and import both pooled items as independent copies
    state = createProfile(
      state,
      { name: '四服副号', homeServerId: 404, avatar: { kind: 'preset', presetId: 'aircraft' } },
      later,
    );
    const altId = getActiveProfile(state).id;
    state = importFromTaskPoolToActiveProfile(
      state,
      [recurringPoolItem.id, limitedPoolItem.id],
      later,
    );

    const altTasks = getActiveProfile(state).tasks;
    expect(altTasks).toHaveLength(2);
    expect(altTasks.map((t) => t.title)).toEqual(['alliance duel prep', '夏日补给冲刺']);

    // Editing or deleting tasks on Main Profile NEVER mutates Alt Profile or removes items from Task Pool
    state = switchActiveProfile(state, mainId, later);
    const mainRecurringId = getActiveProfile(state).tasks[0].id;
    const mainLimitedId = getActiveProfile(state).tasks[1].id;
    state = updateRecurringTask(
      state,
      mainRecurringId,
      { title: '主号已修改标题' },
      later,
    );
    state = deleteTask(state, mainLimitedId, later);

    expect(state.taskPool).toHaveLength(2);
    const altAfterMainEdit = state.profiles.find((p) => p.id === altId)!;
    expect(altAfterMainEdit.tasks.map((t) => t.title)).toEqual([
      'alliance duel prep',
      '夏日补给冲刺',
    ]);

    // Editing or deleting items directly in Task Pool NEVER mutates any Profile's existing copies
    state = updateTaskPoolItem(
      state,
      recurringPoolItem.id,
      {
        title: 'Alliance Duel Prep (池内更新)',
        notes: '新规范',
        completionMode: { type: 'counter', targetCount: 6 },
      },
      later,
    );
    expect(state.taskPool.find((i) => i.id === recurringPoolItem.id)?.title).toBe(
      'Alliance Duel Prep (池内更新)',
    );
    expect(
      state.profiles.find((p) => p.id === altId)!.tasks[0].title,
    ).toBe('alliance duel prep');

    state = deleteTaskPoolItem(state, limitedPoolItem.id, later);
    expect(state.taskPool).toHaveLength(1);
    expect(
      state.profiles.find((p) => p.id === altId)!.tasks.map((t) => t.title),
    ).toEqual(['alliance duel prep', '夏日补给冲刺']);

    // Editing limited task on Alt also never mutates pool
    state = switchActiveProfile(state, altId, later);
    state = updateLimitedTimeTask(
      state,
      altTasks[1].id,
      { title: '小号专属限时', deadlineAt: '2026-06-19T02:00:00.000Z' },
      later,
    );
    expect(state.taskPool).toHaveLength(1);
  });

  it('hydrates legacy stored state missing taskPool and customTemplates cleanly with empty array defaults', () => {
    const legacyState = {
      schemaVersion: 1,
      updatedAt: '2026-06-15T05:00:00.000Z',
      activeProfileId: 'profile-default',
      settings: { theme: 'dark', resetOffsetMinutes: 0, cycleAnchorWeekStart: '2026-01-05' },
      profiles: [
        {
          id: 'profile-default',
          name: '主号指挥官',
          tasks: [],
          goals: [],
          dailyState: { gameDay: '2026-06-15', completedTaskIds: {}, taskCounts: {} },
          history: [],
          updatedAt: '2026-06-15T05:00:00.000Z',
        },
      ],
      scopedServers: {},
    };

    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify(legacyState),
    });

    const loaded = loadState(storage, new Date('2026-06-15T05:00:00.000Z'));
    expect(loaded.taskPool).toEqual([]);
    expect(loaded.customTemplates).toEqual([]);
  });

  it('automatically migrates legacy English preset titles to Simplified Chinese across tasks, taskPool, and customTemplates while keeping user-customized titles intact', () => {
    const legacyState = {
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
            {
              id: 't2',
              kind: 'recurring',
              title: 'My Custom Task',
              category: 'daily',
              icon: { kind: 'tactical', badgeId: 'secret-task' },
              completionMode: { type: 'checkbox' },
              recurrence: { type: 'daily' },
              paused: false,
              order: 1,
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
          id: 'pool-1',
          kind: 'recurring',
          title: 'Honor Store',
          category: 'store',
          icon: { kind: 'lucide', iconId: 'trophy' },
          completionMode: { type: 'checkbox' },
          recurrence: { type: 'lastDayOfMonth' },
          createdAt: '2026-06-15T05:00:00.000Z',
          updatedAt: '2026-06-15T05:00:00.000Z',
        },
      ],
      customTemplates: [
        {
          id: 'tpl-1',
          name: '旧模板',
          tasks: [
            {
              kind: 'recurring',
              title: 'Storm Arena',
              category: 'arena',
              icon: { kind: 'tactical', badgeId: 'arena' },
              completionMode: { type: 'checkbox' },
              recurrence: { type: 'weekOfCycle', cycleWeeks: 3, activeWeeks: [1] },
            },
          ],
          createdAt: '2026-06-15T05:00:00.000Z',
          updatedAt: '2026-06-15T05:00:00.000Z',
        },
      ],
      scopedServers: {},
    };

    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify(legacyState),
    });

    const loaded = loadState(storage, new Date('2026-06-15T05:00:00.000Z'));
    expect(loaded.profiles[0].tasks.map((t) => t.title)).toEqual([
      '秘密任务',
      'My Custom Task',
    ]);
    expect(loaded.taskPool[0].title).toBe('荣耀商店');
    expect(loaded.customTemplates[0].tasks[0].title).toBe('风暴竞技场');
  });
});
