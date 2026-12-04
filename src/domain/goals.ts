import {
  AVATAR_MAX_BYTES,
  isValidAvatarUrl,
  isValidUploadedAvatarDataUrl,
} from './avatar';
import { isValidGameDay } from './schedule';
import type {
  Goal,
  GoalCategoryId,
  GoalIcon,
  GoalPresetIconId,
  GoalProgress,
  Profile,
} from './types';

export const GOALS_PANEL_KEY = 'goals';
export const DEFAULT_GOAL_CATEGORY: GoalCategoryId = 'hero';
export const DEFAULT_GOAL_PRESET_ICON_ID: GoalPresetIconId = 'hero-star';

export const MIN_NUMERIC_GOAL_TARGET = 1;
export const MAX_NUMERIC_GOAL_VALUE = 999_999_999;
export const DEFAULT_NUMERIC_GOAL_TARGET = 100;
export const DEFAULT_NUMERIC_GOAL_UNIT = '碎片';

export const MIN_GOAL_TARGET_STARS = 1;
export const MAX_GOAL_TARGET_STARS = 10;
export const DEFAULT_GOAL_TARGET_STARS = 5;
export const GOAL_STAR_STEP = 0.5;

export interface GoalCategoryDefinition {
  id: GoalCategoryId;
  label: string;
  englishLabel: string;
  badgeClass: string;
  dotClass: string;
}

export const GOAL_CATEGORIES: readonly GoalCategoryDefinition[] = [
  {
    id: 'hero',
    label: '英雄',
    englishLabel: 'Hero',
    badgeClass: 'border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300',
    dotClass: 'bg-amber-500 dark:bg-amber-400',
  },
  {
    id: 'building',
    label: '建筑',
    englishLabel: 'Building',
    badgeClass: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    dotClass: 'bg-emerald-500 dark:bg-emerald-400',
  },
  {
    id: 'tech',
    label: '科技',
    englishLabel: 'Tech',
    badgeClass: 'border-cyan-500/35 bg-cyan-500/12 text-cyan-700 dark:text-cyan-300',
    dotClass: 'bg-cyan-500 dark:bg-cyan-400',
  },
  {
    id: 'gear',
    label: '装备',
    englishLabel: 'Gear',
    badgeClass: 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300',
    dotClass: 'bg-rose-500 dark:bg-rose-400',
  },
  {
    id: 'other',
    label: '其他',
    englishLabel: 'Other',
    badgeClass: 'border-slate-500/35 bg-slate-500/12 text-slate-700 dark:text-slate-300',
    dotClass: 'bg-slate-500 dark:bg-slate-400',
  },
] as const;

export interface GoalPresetIconDefinition {
  id: GoalPresetIconId;
  label: string;
  shortLabel: string;
  accentClass: string;
  bgClass: string;
  borderClass: string;
}

export const GOAL_PRESET_ICONS: readonly GoalPresetIconDefinition[] = [
  {
    id: 'hero-star',
    label: '英雄升星徽章',
    shortLabel: '英雄星级',
    accentClass: 'text-amber-600 dark:text-amber-300',
    bgClass: 'bg-amber-500/15',
    borderClass: 'border-amber-500/40 dark:border-amber-400/40',
  },
  {
    id: 'hq-base',
    label: '总部基地',
    shortLabel: '总部建筑',
    accentClass: 'text-emerald-600 dark:text-emerald-300',
    bgClass: 'bg-emerald-500/15',
    borderClass: 'border-emerald-500/40 dark:border-emerald-400/40',
  },
  {
    id: 'tech-lab',
    label: '科研中心',
    shortLabel: '科技研发',
    accentClass: 'text-cyan-600 dark:text-cyan-300',
    bgClass: 'bg-cyan-500/15',
    borderClass: 'border-cyan-500/40 dark:border-cyan-400/40',
  },
  {
    id: 'gear-shield',
    label: '神话装备',
    shortLabel: '武器装备',
    accentClass: 'text-rose-600 dark:text-rose-300',
    bgClass: 'bg-rose-500/15',
    borderClass: 'border-rose-500/40 dark:border-rose-400/40',
  },
  {
    id: 'troop-tank',
    label: '坦克编队',
    shortLabel: '坦克军团',
    accentClass: 'text-lime-600 dark:text-lime-300',
    bgClass: 'bg-lime-500/15',
    borderClass: 'border-lime-500/40 dark:border-lime-400/40',
  },
  {
    id: 'troop-air',
    label: '空军编队',
    shortLabel: '空军战机',
    accentClass: 'text-sky-600 dark:text-sky-300',
    bgClass: 'bg-sky-500/15',
    borderClass: 'border-sky-500/40 dark:border-sky-400/40',
  },
  {
    id: 'troop-missile',
    label: '导弹编队',
    shortLabel: '导弹部队',
    accentClass: 'text-orange-600 dark:text-orange-300',
    bgClass: 'bg-orange-500/15',
    borderClass: 'border-orange-500/40 dark:border-orange-400/40',
  },
  {
    id: 'trophy',
    label: '战区荣耀',
    shortLabel: '赛季荣耀',
    accentClass: 'text-indigo-600 dark:text-indigo-300',
    bgClass: 'bg-indigo-500/15',
    borderClass: 'border-indigo-500/40 dark:border-indigo-400/40',
  },
] as const;

export function createDefaultGoalIcon(
  presetId: GoalPresetIconId = DEFAULT_GOAL_PRESET_ICON_ID,
): GoalIcon {
  return { kind: 'preset', presetId };
}

export function isGoalCategoryId(value: unknown): value is GoalCategoryId {
  return (
    typeof value === 'string' &&
    GOAL_CATEGORIES.some((category) => category.id === value)
  );
}

export function sanitizeGoalCategory(raw: unknown): GoalCategoryId {
  return isGoalCategoryId(raw) ? raw : DEFAULT_GOAL_CATEGORY;
}

export function getGoalCategoryDefinition(
  categoryId: GoalCategoryId,
): GoalCategoryDefinition {
  return (
    GOAL_CATEGORIES.find((category) => category.id === categoryId) ??
    GOAL_CATEGORIES[0]
  );
}

export function isGoalPresetIconId(value: unknown): value is GoalPresetIconId {
  return (
    typeof value === 'string' &&
    GOAL_PRESET_ICONS.some((preset) => preset.id === value)
  );
}

export function getGoalPresetIconDefinition(
  presetId: GoalPresetIconId,
): GoalPresetIconDefinition {
  return (
    GOAL_PRESET_ICONS.find((preset) => preset.id === presetId) ??
    GOAL_PRESET_ICONS[0]
  );
}

export function sanitizeGoalIcon(raw: unknown): GoalIcon {
  if (typeof raw !== 'object' || raw === null) {
    return createDefaultGoalIcon();
  }
  const record = raw as Record<string, unknown>;
  if (record.kind === 'preset' && isGoalPresetIconId(record.presetId)) {
    return { kind: 'preset', presetId: record.presetId };
  }
  if (
    record.kind === 'url' &&
    typeof record.url === 'string' &&
    isValidAvatarUrl(record.url)
  ) {
    return { kind: 'url', url: record.url.trim() };
  }
  if (
    record.kind === 'upload' &&
    typeof record.dataUrl === 'string' &&
    isValidUploadedAvatarDataUrl(record.dataUrl, AVATAR_MAX_BYTES)
  ) {
    return { kind: 'upload', dataUrl: record.dataUrl };
  }
  return createDefaultGoalIcon();
}

export function sanitizeGoalTargetDate(raw: unknown): string | undefined {
  if (typeof raw !== 'string') {
    return undefined;
  }
  const trimmed = raw.trim();
  return isValidGameDay(trimmed) ? trimmed : undefined;
}

function roundToHalfStar(value: number): number {
  return Math.round(value * 2) / 2;
}

function clampNumericTarget(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_NUMERIC_GOAL_TARGET;
  }
  return Math.max(
    MIN_NUMERIC_GOAL_TARGET,
    Math.min(MAX_NUMERIC_GOAL_VALUE, Math.round(raw)),
  );
}

function clampNumericCurrent(raw: unknown, target: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return 0;
  }
  return Math.max(0, Math.min(target, Math.round(raw)));
}

function clampTargetStars(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_GOAL_TARGET_STARS;
  }
  return Math.max(
    MIN_GOAL_TARGET_STARS,
    Math.min(MAX_GOAL_TARGET_STARS, Math.round(raw)),
  );
}

function clampCurrentStars(raw: unknown, targetStars: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return 0;
  }
  const snapped = roundToHalfStar(raw);
  return Math.max(0, Math.min(targetStars, snapped));
}

export function sanitizeGoalProgress(raw: unknown): GoalProgress {
  if (typeof raw !== 'object' || raw === null) {
    return { mode: 'none' };
  }
  const record = raw as Record<string, unknown>;
  if (record.mode === 'numeric') {
    const target = clampNumericTarget(record.target);
    const current = clampNumericCurrent(record.current, target);
    const unit = typeof record.unit === 'string' ? record.unit.trim().slice(0, 24) : '';
    return {
      mode: 'numeric',
      current,
      target,
      unit,
    };
  }
  if (record.mode === 'stars') {
    const targetStars = clampTargetStars(record.targetStars);
    const currentStars = clampCurrentStars(record.currentStars, targetStars);
    return {
      mode: 'stars',
      currentStars,
      targetStars,
    };
  }
  return { mode: 'none' };
}

export function adjustGoalNumericProgress(
  progress: Extract<GoalProgress, { mode: 'numeric' }>,
  delta: number,
): Extract<GoalProgress, { mode: 'numeric' }> {
  const safeDelta = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  return {
    ...progress,
    current: clampNumericCurrent(progress.current + safeDelta, progress.target),
  };
}

export function setGoalNumericProgress(
  progress: Extract<GoalProgress, { mode: 'numeric' }>,
  nextCurrent: number,
): Extract<GoalProgress, { mode: 'numeric' }> {
  return {
    ...progress,
    current: clampNumericCurrent(nextCurrent, progress.target),
  };
}

export function adjustGoalStarProgress(
  progress: Extract<GoalProgress, { mode: 'stars' }>,
  delta: number,
): Extract<GoalProgress, { mode: 'stars' }> {
  const safeDelta = Number.isFinite(delta) ? delta : 0;
  return {
    ...progress,
    currentStars: clampCurrentStars(
      progress.currentStars + safeDelta,
      progress.targetStars,
    ),
  };
}

export function setGoalStarProgress(
  progress: Extract<GoalProgress, { mode: 'stars' }>,
  nextStars: number,
): Extract<GoalProgress, { mode: 'stars' }> {
  return {
    ...progress,
    currentStars: clampCurrentStars(nextStars, progress.targetStars),
  };
}

export function calculateGoalProgressPercentage(
  progress: GoalProgress,
): number | null {
  if (progress.mode === 'none') {
    return null;
  }
  if (progress.mode === 'numeric') {
    if (progress.target <= 0) {
      return 0;
    }
    return Math.min(
      100,
      Math.max(0, Math.round((progress.current / progress.target) * 100)),
    );
  }
  if (progress.targetStars <= 0) {
    return 0;
  }
  return Math.min(
    100,
    Math.max(0, Math.round((progress.currentStars / progress.targetStars) * 100)),
  );
}

export function formatStarNumber(value: number): string {
  const rounded = roundToHalfStar(value);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function formatGoalProgressSummary(progress: GoalProgress): string {
  if (progress.mode === 'none') {
    return '无数值进度';
  }
  if (progress.mode === 'numeric') {
    return progress.unit
      ? `${progress.current} / ${progress.target} ${progress.unit}`
      : `${progress.current} / ${progress.target}`;
  }
  return `${formatStarNumber(progress.currentStars)}★ / ${formatStarNumber(progress.targetStars)}★`;
}

export function isGoalsPanelCollapsed(
  profile: Pick<Profile, 'preferences'>,
): boolean {
  const explicit = profile.preferences.collapsedPanels[GOALS_PANEL_KEY];
  return explicit === undefined ? true : explicit;
}

export interface PartitionedGoals {
  active: Goal[];
  completed: Goal[];
}

export function partitionProfileGoals(goals: readonly Goal[]): PartitionedGoals {
  const active: Goal[] = [];
  const completed: Goal[] = [];

  for (const goal of goals) {
    if (goal.completed) {
      completed.push(goal);
    } else {
      active.push(goal);
    }
  }

  active.sort((a, b) => a.order - b.order);
  completed.sort((a, b) => {
    const aTime = a.completedAt ?? a.updatedAt;
    const bTime = b.completedAt ?? b.updatedAt;
    if (aTime !== bTime) {
      return bTime.localeCompare(aTime);
    }
    return a.order - b.order;
  });

  return { active, completed };
}
