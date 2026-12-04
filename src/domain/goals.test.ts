import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../test/environment';
import {
  DEFAULT_GOAL_CATEGORY,
  DEFAULT_GOAL_PRESET_ICON_ID,
  GOAL_CATEGORIES,
  GOAL_PRESET_ICONS,
  adjustGoalNumericProgress,
  adjustGoalStarProgress,
  calculateGoalProgressPercentage,
  formatGoalProgressSummary,
  isGoalsPanelCollapsed,
  partitionProfileGoals,
  sanitizeGoalCategory,
  sanitizeGoalIcon,
  sanitizeGoalProgress,
  sanitizeGoalTargetDate,
  setGoalNumericProgress,
  setGoalStarProgress,
} from './goals';
import {
  STORAGE_KEY,
  addGoal,
  addRecurringTask,
  calculateDailyProgress,
  createProfile,
  deleteGoal,
  getActiveProfile,
  loadState,
  reconcileGameDay,
  saveState,
  switchActiveProfile,
  toggleGoalCompleted,
  toggleTaskCompletion,
  updateGoal,
  updateGoalProgress,
} from './store';
import type { Goal, Profile } from './types';

describe('Goals Domain — Categories, Icons, Progress Math & Panel Default State', () => {
  it('sanitizes Goal categories, preset/url/upload icons, and target dates safely', () => {
    expect(GOAL_CATEGORIES.map((c) => c.id)).toEqual([
      'hero',
      'building',
      'tech',
      'gear',
      'other',
    ]);
    expect(GOAL_PRESET_ICONS.length).toBeGreaterThanOrEqual(6);

    expect(sanitizeGoalCategory('hero')).toBe('hero');
    expect(sanitizeGoalCategory('gear')).toBe('gear');
    expect(sanitizeGoalCategory('unknown')).toBe(DEFAULT_GOAL_CATEGORY);

    expect(sanitizeGoalIcon({ kind: 'preset', presetId: 'hero-star' })).toEqual({
      kind: 'preset',
      presetId: 'hero-star',
    });
    expect(
      sanitizeGoalIcon({ kind: 'url', url: ' https://example.com/adam.png ' }),
    ).toEqual({
      kind: 'url',
      url: 'https://example.com/adam.png',
    });
    expect(
      sanitizeGoalIcon({ kind: 'url', url: 'javascript:alert(1)' }),
    ).toEqual({
      kind: 'preset',
      presetId: DEFAULT_GOAL_PRESET_ICON_ID,
    });
    expect(
      sanitizeGoalIcon({
        kind: 'upload',
        dataUrl: 'data:image/webp;base64,AAAA',
      }),
    ).toEqual({
      kind: 'upload',
      dataUrl: 'data:image/webp;base64,AAAA',
    });
    expect(sanitizeGoalIcon(null)).toEqual({
      kind: 'preset',
      presetId: DEFAULT_GOAL_PRESET_ICON_ID,
    });

    expect(sanitizeGoalTargetDate('2026-08-31')).toBe('2026-08-31');
    expect(sanitizeGoalTargetDate('2026-02-29')).toBeUndefined();
    expect(sanitizeGoalTargetDate('invalid')).toBeUndefined();
    expect(sanitizeGoalTargetDate('')).toBeUndefined();
  });

  it('sanitizes and computes numeric and half-star progress modes accurately', () => {
    // Simple milestone mode
    expect(sanitizeGoalProgress({ mode: 'none' })).toEqual({ mode: 'none' });
    expect(calculateGoalProgressPercentage({ mode: 'none' })).toBeNull();
    expect(formatGoalProgressSummary({ mode: 'none' })).toBe('无数值进度');

    // Numeric mode: clamps current to [0, target], target >= 1, trims unit
    const numeric = sanitizeGoalProgress({
      mode: 'numeric',
      current: 240,
      target: 500,
      unit: ' 碎片 ',
    });
    expect(numeric).toEqual({
      mode: 'numeric',
      current: 240,
      target: 500,
      unit: '碎片',
    });
    if (numeric.mode !== 'numeric') {
      throw new Error('Expected numeric progress mode');
    }
    expect(calculateGoalProgressPercentage(numeric)).toBe(48);
    expect(formatGoalProgressSummary(numeric)).toBe('240 / 500 碎片');

    const incremented = adjustGoalNumericProgress(numeric, 10);
    expect(incremented).toEqual({
      mode: 'numeric',
      current: 250,
      target: 500,
      unit: '碎片',
    });
    expect(calculateGoalProgressPercentage(incremented)).toBe(50);

    const clampedHigh = setGoalNumericProgress(numeric, 999);
    expect(clampedHigh).toEqual({
      mode: 'numeric',
      current: 500,
      target: 500,
      unit: '碎片',
    });
    expect(calculateGoalProgressPercentage(clampedHigh)).toBe(100);

    const clampedLow = adjustGoalNumericProgress(numeric, -500);
    expect(clampedLow).toEqual({
      mode: 'numeric',
      current: 0,
      target: 500,
      unit: '碎片',
    });

    // Stars mode: supports 0.5-star increments up to targetStars
    const stars = sanitizeGoalProgress({
      mode: 'stars',
      currentStars: 3.5,
      targetStars: 5,
    });
    expect(stars).toEqual({
      mode: 'stars',
      currentStars: 3.5,
      targetStars: 5,
    });
    if (stars.mode !== 'stars') {
      throw new Error('Expected stars progress mode');
    }
    expect(calculateGoalProgressPercentage(stars)).toBe(70);
    expect(formatGoalProgressSummary(stars)).toBe('3.5★ / 5★');

    const plusHalf = adjustGoalStarProgress(stars, 0.5);
    expect(plusHalf).toEqual({
      mode: 'stars',
      currentStars: 4,
      targetStars: 5,
    });
    expect(formatGoalProgressSummary(plusHalf)).toBe('4★ / 5★');

    const directStars = setGoalStarProgress(stars, 4.74);
    expect(directStars).toEqual({
      mode: 'stars',
      currentStars: 4.5,
      targetStars: 5,
    });

    const overMaxStars = adjustGoalStarProgress(stars, 10);
    expect(overMaxStars).toEqual({
      mode: 'stars',
      currentStars: 5,
      targetStars: 5,
    });
  });

  it('treats Goals panel as collapsed by default when collapsedPanels.goals is undefined and partitions active vs completed Goals', () => {
    const baseProfile = {
      preferences: {
        autoSinkCompleted: false,
        collapsedPanels: {},
      },
    } as Pick<Profile, 'preferences'>;

    expect(isGoalsPanelCollapsed(baseProfile)).toBe(true);
    expect(
      isGoalsPanelCollapsed({
        preferences: { autoSinkCompleted: false, collapsedPanels: { goals: false } },
      }),
    ).toBe(false);
    expect(
      isGoalsPanelCollapsed({
        preferences: { autoSinkCompleted: false, collapsedPanels: { goals: true } },
      }),
    ).toBe(true);

    const sampleGoals: Goal[] = [
      {
        id: 'g-2',
        title: '解锁 T10 兵种',
        category: 'tech',
        icon: { kind: 'preset', presetId: 'tech-lab' },
        progress: { mode: 'none' },
        completed: false,
        order: 1,
        createdAt: '2026-06-15T05:00:00.000Z',
        updatedAt: '2026-06-15T05:00:00.000Z',
      },
      {
        id: 'g-3',
        title: '总部升 30 级',
        category: 'building',
        icon: { kind: 'preset', presetId: 'hq-base' },
        progress: { mode: 'numeric', current: 30, target: 30, unit: '级' },
        completed: true,
        completedAt: '2026-06-14T10:00:00.000Z',
        order: 2,
        createdAt: '2026-06-10T05:00:00.000Z',
        updatedAt: '2026-06-14T10:00:00.000Z',
      },
      {
        id: 'g-1',
        title: 'Adam 升至 5★',
        category: 'hero',
        icon: { kind: 'preset', presetId: 'hero-star' },
        progress: { mode: 'stars', currentStars: 3.5, targetStars: 5 },
        completed: false,
        order: 0,
        createdAt: '2026-06-15T04:00:00.000Z',
        updatedAt: '2026-06-15T04:00:00.000Z',
      },
    ];

    const partitioned = partitionProfileGoals(sampleGoals);
    expect(partitioned.active.map((g) => g.id)).toEqual(['g-1', 'g-2']);
    expect(partitioned.completed.map((g) => g.id)).toEqual(['g-3']);
  });
});

describe('AppState Store — Per-Profile Goals Persistence, Isolation & Zero Impact on Daily Progress', () => {
  it('hydrates legacy stored Profiles without goals to an empty array safely', () => {
    const legacyPayload = {
      schemaVersion: 1,
      updatedAt: '2026-06-15T05:00:00.000Z',
      activeProfileId: 'profile-legacy',
      settings: { theme: 'dark', resetOffsetMinutes: 0 },
      profiles: [
        {
          id: 'profile-legacy',
          name: '老号档案',
          tasks: [],
          dailyState: { gameDay: '2026-06-15', completedTaskIds: {}, taskCounts: {} },
          updatedAt: '2026-06-15T05:00:00.000Z',
        },
      ],
    };

    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify(legacyPayload),
    });
    const state = loadState(storage, new Date('2026-06-15T05:00:00.000Z'));

    expect(getActiveProfile(state).goals).toEqual([]);
    expect(isGoalsPanelCollapsed(getActiveProfile(state))).toBe(true);
  });

  it('supports Goal CRUD, quick progress updates, archive/reopen without losing history, and persists across reloads', () => {
    const storage = createMemoryStorage();
    const t1 = new Date('2026-06-15T05:00:00.000Z');
    const t2 = new Date('2026-06-15T06:00:00.000Z');
    const t3 = new Date('2026-06-15T07:00:00.000Z');

    let state = loadState(storage, t1);
    state = addGoal(
      state,
      {
        title: '将 Adam 升至 5★',
        category: 'hero',
        icon: { kind: 'url', url: 'https://example.com/adam.png' },
        progress: { mode: 'stars', currentStars: 3.5, targetStars: 5 },
        targetDate: '2026-08-01',
        notes: '保留通用 UR 碎片给英雄日',
      },
      t1,
    );
    state = addGoal(
      state,
      {
        title: '攒满 T10 科技金币',
        category: 'tech',
        icon: { kind: 'preset', presetId: 'tech-lab' },
        progress: { mode: 'numeric', current: 240, target: 500, unit: '碎片' },
      },
      t1,
    );

    const [adamGoal, techGoal] = getActiveProfile(state).goals;
    expect(adamGoal.title).toBe('将 Adam 升至 5★');
    expect(adamGoal.category).toBe('hero');
    expect(adamGoal.progress).toEqual({ mode: 'stars', currentStars: 3.5, targetStars: 5 });
    expect(adamGoal.targetDate).toBe('2026-08-01');
    expect(adamGoal.notes).toBe('保留通用 UR 碎片给英雄日');
    expect(adamGoal.completed).toBe(false);

    // Quick progress updates
    state = updateGoalProgress(
      state,
      adamGoal.id,
      { mode: 'stars', currentStars: 4.5, targetStars: 5 },
      t2,
    );
    state = updateGoalProgress(
      state,
      techGoal.id,
      { mode: 'numeric', current: 320, target: 500, unit: '碎片' },
      t2,
    );

    // Edit goal details
    state = updateGoal(
      state,
      adamGoal.id,
      {
        title: 'Adam 满星 5★ 冲刺',
        category: 'hero',
        icon: { kind: 'url', url: 'https://example.com/adam.png' },
        progress: { mode: 'stars', currentStars: 5, targetStars: 5 },
        targetDate: '2026-07-15',
        notes: '已满星冲刺',
      },
      t2,
    );

    // Complete / archive Adam goal, then reopen -> history & details preserved
    state = toggleGoalCompleted(state, adamGoal.id, t2);
    saveState(storage, state);

    const reloaded = loadState(storage, t3);
    const reloadedAdam = getActiveProfile(reloaded).goals.find((g) => g.id === adamGoal.id)!;
    const reloadedTech = getActiveProfile(reloaded).goals.find((g) => g.id === techGoal.id)!;
    expect(reloadedAdam.completed).toBe(true);
    expect(reloadedAdam.completedAt).toBe(t2.toISOString());
    expect(reloadedAdam.notes).toBe('已满星冲刺');
    expect(reloadedTech.progress).toEqual({
      mode: 'numeric',
      current: 320,
      target: 500,
      unit: '碎片',
    });

    // Reopen archived goal preserves progress, notes, targetDate
    const reopenedState = toggleGoalCompleted(reloaded, adamGoal.id, t3);
    const reopenedAdam = getActiveProfile(reopenedState).goals.find((g) => g.id === adamGoal.id)!;
    expect(reopenedAdam.completed).toBe(false);
    expect(reopenedAdam.completedAt).toBeUndefined();
    expect(reopenedAdam.progress).toEqual({ mode: 'stars', currentStars: 5, targetStars: 5 });
    expect(reopenedAdam.notes).toBe('已满星冲刺');

    // Delete goal
    const afterDelete = deleteGoal(reopenedState, techGoal.id, t3);
    expect(getActiveProfile(afterDelete).goals.map((g) => g.id)).toEqual([adamGoal.id]);
  });

  it('isolates Goals per Profile, preserves Goals across Game Day rollover, and never changes daily progress', () => {
    const storage = createMemoryStorage();
    const beforeReset = new Date('2026-06-15T01:55:00.000Z'); // Game Day 2026-06-14
    const afterReset = new Date('2026-06-15T02:05:00.000Z'); // Game Day 2026-06-15

    let state = loadState(storage, beforeReset);
    const mainProfileId = getActiveProfile(state).id;

    // Add 2 daily tasks and complete 1 -> 1 / 2 (50%)
    state = addRecurringTask(state, { title: 'Secret Tasks' }, beforeReset);
    state = addRecurringTask(state, { title: 'Truck Dispatch' }, beforeReset);
    state = toggleTaskCompletion(state, getActiveProfile(state).tasks[0].id, beforeReset);

    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 1,
      total: 2,
      percentage: 50,
    });

    // Add, update, and complete Goals -> daily progress MUST stay 1 / 2 (50%)
    state = addGoal(
      state,
      { title: '解锁 T10 兵种', category: 'tech', progress: { mode: 'none' } },
      beforeReset,
    );
    state = addGoal(
      state,
      {
        title: '装备红装 40 级',
        category: 'gear',
        progress: { mode: 'numeric', current: 20, target: 40, unit: '级' },
      },
      beforeReset,
    );
    const firstGoalId = getActiveProfile(state).goals[0].id;
    state = toggleGoalCompleted(state, firstGoalId, beforeReset);

    expect(calculateDailyProgress(getActiveProfile(state))).toEqual({
      completed: 1,
      total: 2,
      percentage: 50,
    });

    // Create Alt Profile -> isolated empty goals
    state = createProfile(
      state,
      {
        name: '小号农场',
        homeServerId: 202,
        avatar: { kind: 'preset', presetId: 'tank' },
      },
      beforeReset,
    );
    expect(getActiveProfile(state).goals).toEqual([]);
    state = addGoal(
      state,
      { title: '小号总部 27 级', category: 'building', progress: { mode: 'none' } },
      beforeReset,
    );
    expect(getActiveProfile(state).goals.map((g) => g.title)).toEqual(['小号总部 27 级']);

    // Switch back to Main Profile -> Main's goals untouched
    state = switchActiveProfile(state, mainProfileId, beforeReset);
    expect(getActiveProfile(state).goals.map((g) => g.title)).toEqual([
      '解锁 T10 兵种',
      '装备红装 40 级',
    ]);

    // Roll over Game Day -> daily tasks reset, Goals remain intact
    const rolled = reconcileGameDay(state, afterReset);
    const mainAfterRoll = getActiveProfile(rolled);
    expect(mainAfterRoll.dailyState.gameDay).toBe('2026-06-15');
    expect(calculateDailyProgress(mainAfterRoll)).toEqual({
      completed: 0,
      total: 2,
      percentage: 0,
    });
    expect(mainAfterRoll.goals).toHaveLength(2);
    expect(mainAfterRoll.goals[0].completed).toBe(true);
    expect(mainAfterRoll.goals[1].progress).toEqual({
      mode: 'numeric',
      current: 20,
      target: 40,
      unit: '级',
    });
  });
});
