import {
  AVATAR_MAX_BYTES,
  isValidAvatarUrl,
  isValidUploadedAvatarDataUrl,
} from './avatar';
import type {
  TacticalBadgeId,
  TaskCategoryId,
  TaskIcon,
  TaskLucideIconId,
} from './types';

export interface TaskCategoryDefinition {
  id: TaskCategoryId;
  label: string;
  badgeClass: string;
  dotClass: string;
}

export const TASK_CATEGORIES: readonly TaskCategoryDefinition[] = [
  {
    id: 'daily',
    label: '每日必做',
    badgeClass: 'border-cyan-500/35 bg-cyan-500/12 text-cyan-700 dark:text-cyan-300',
    dotClass: 'bg-cyan-500 dark:bg-cyan-400',
  },
  {
    id: 'combat',
    label: '战斗 / Boss',
    badgeClass: 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300',
    dotClass: 'bg-rose-500 dark:bg-rose-400',
  },
  {
    id: 'alliance',
    label: '联盟 / VS',
    badgeClass: 'border-indigo-500/35 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300',
    dotClass: 'bg-indigo-500 dark:bg-indigo-400',
  },
  {
    id: 'arena',
    label: '竞技场',
    badgeClass: 'border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300',
    dotClass: 'bg-amber-500 dark:bg-amber-400',
  },
  {
    id: 'store',
    label: '商店兑换',
    badgeClass: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    dotClass: 'bg-emerald-500 dark:bg-emerald-400',
  },
  {
    id: 'event',
    label: '周期活动',
    badgeClass: 'border-violet-500/35 bg-violet-500/12 text-violet-700 dark:text-violet-300',
    dotClass: 'bg-violet-500 dark:bg-violet-400',
  },
  {
    id: 'custom',
    label: '其他',
    badgeClass: 'border-slate-500/35 bg-slate-500/12 text-slate-700 dark:text-slate-300',
    dotClass: 'bg-slate-500 dark:bg-slate-400',
  },
] as const;

export const DEFAULT_TASK_CATEGORY: TaskCategoryId = 'daily';

export interface TacticalBadgeDefinition {
  id: TacticalBadgeId;
  label: string;
  shortLabel: string;
  accentClass: string;
  bgClass: string;
  borderClass: string;
}

export const TACTICAL_BADGES: readonly TacticalBadgeDefinition[] = [
  {
    id: 'secret-task',
    label: 'Secret Tasks 密令',
    shortLabel: '秘密任务',
    accentClass: 'text-amber-600 dark:text-amber-300',
    bgClass: 'bg-amber-500/15',
    borderClass: 'border-amber-500/40 dark:border-amber-400/40',
  },
  {
    id: 'truck',
    label: 'Truck 军用卡车',
    shortLabel: '卡车',
    accentClass: 'text-emerald-600 dark:text-emerald-300',
    bgClass: 'bg-emerald-500/15',
    borderClass: 'border-emerald-500/40 dark:border-emerald-400/40',
  },
  {
    id: 'radar',
    label: 'Radar 雷达扫描',
    shortLabel: '雷达',
    accentClass: 'text-cyan-600 dark:text-cyan-300',
    bgClass: 'bg-cyan-500/15',
    borderClass: 'border-cyan-500/40 dark:border-cyan-400/40',
  },
  {
    id: 'crystal-boss',
    label: 'Crystal Boss 水晶首领',
    shortLabel: '水晶 Boss',
    accentClass: 'text-sky-600 dark:text-sky-300',
    bgClass: 'bg-sky-500/15',
    borderClass: 'border-sky-500/40 dark:border-sky-400/40',
  },
  {
    id: 'code-boss',
    label: 'Code Boss 生化核心',
    shortLabel: 'Code Boss',
    accentClass: 'text-fuchsia-600 dark:text-fuchsia-300',
    bgClass: 'bg-fuchsia-500/15',
    borderClass: 'border-fuchsia-500/40 dark:border-fuchsia-400/40',
  },
  {
    id: 'doom-walker',
    label: 'Doom Walker 末日行者',
    shortLabel: '末日行者',
    accentClass: 'text-rose-600 dark:text-rose-300',
    bgClass: 'bg-rose-500/15',
    borderClass: 'border-rose-500/40 dark:border-rose-400/40',
  },
  {
    id: 'store',
    label: 'Store 补给商店',
    shortLabel: '商店',
    accentClass: 'text-teal-600 dark:text-teal-300',
    bgClass: 'bg-teal-500/15',
    borderClass: 'border-teal-500/40 dark:border-teal-400/40',
  },
  {
    id: 'arena',
    label: 'Arena 竞技盾剑',
    shortLabel: '竞技场',
    accentClass: 'text-orange-600 dark:text-orange-300',
    bgClass: 'bg-orange-500/15',
    borderClass: 'border-orange-500/40 dark:border-orange-400/40',
  },
  {
    id: 'vs-duel',
    label: 'VS Duel 联盟对决',
    shortLabel: 'VS 对决',
    accentClass: 'text-indigo-600 dark:text-indigo-300',
    bgClass: 'bg-indigo-500/15',
    borderClass: 'border-indigo-500/40 dark:border-indigo-400/40',
  },
  {
    id: 'arms-race',
    label: 'Arms Race 军备竞赛',
    shortLabel: '军备竞赛',
    accentClass: 'text-blue-600 dark:text-blue-300',
    bgClass: 'bg-blue-500/15',
    borderClass: 'border-blue-500/40 dark:border-blue-400/40',
  },
  {
    id: 'shiny-star',
    label: 'Shiny Task 闪亮星徽',
    shortLabel: '闪亮任务',
    accentClass: 'text-yellow-600 dark:text-yellow-300',
    bgClass: 'bg-yellow-500/15',
    borderClass: 'border-yellow-500/40 dark:border-yellow-400/40',
  },
  {
    id: 'stamina',
    label: 'Free Stamina 战术体力',
    shortLabel: '体力',
    accentClass: 'text-lime-600 dark:text-lime-300',
    bgClass: 'bg-lime-500/15',
    borderClass: 'border-lime-500/40 dark:border-lime-400/40',
  },
] as const;

export interface TaskLucideIconDefinition {
  id: TaskLucideIconId;
  label: string;
}

export const TASK_LUCIDE_ICONS: readonly TaskLucideIconDefinition[] = [
  { id: 'shield', label: '护盾' },
  { id: 'swords', label: '双剑' },
  { id: 'flame', label: '烈焰' },
  { id: 'crosshair', label: '准星' },
  { id: 'trophy', label: '奖杯' },
  { id: 'gift', label: '宝箱' },
  { id: 'zap', label: '闪电' },
  { id: 'clock', label: '时钟' },
  { id: 'calendar', label: '日程' },
  { id: 'star', label: '星标' },
  { id: 'target', label: '靶心' },
  { id: 'flag', label: '战旗' },
  { id: 'coins', label: '金币' },
  { id: 'package', label: '补给' },
  { id: 'users', label: '盟友' },
  { id: 'wrench', label: '整备' },
] as const;

export const DEFAULT_TACTICAL_BADGE_ID: TacticalBadgeId = 'secret-task';

export function createDefaultTaskIcon(
  badgeId: TacticalBadgeId = DEFAULT_TACTICAL_BADGE_ID,
): TaskIcon {
  return { kind: 'tactical', badgeId };
}

export function isTaskCategoryId(value: unknown): value is TaskCategoryId {
  return (
    typeof value === 'string' &&
    TASK_CATEGORIES.some((category) => category.id === value)
  );
}

export function getTaskCategoryDefinition(
  categoryId: TaskCategoryId,
): TaskCategoryDefinition {
  return (
    TASK_CATEGORIES.find((category) => category.id === categoryId) ??
    TASK_CATEGORIES[0]
  );
}

export function isTacticalBadgeId(value: unknown): value is TacticalBadgeId {
  return (
    typeof value === 'string' &&
    TACTICAL_BADGES.some((badge) => badge.id === value)
  );
}

export function getTacticalBadgeDefinition(
  badgeId: TacticalBadgeId,
): TacticalBadgeDefinition {
  return (
    TACTICAL_BADGES.find((badge) => badge.id === badgeId) ?? TACTICAL_BADGES[0]
  );
}

export function isTaskLucideIconId(value: unknown): value is TaskLucideIconId {
  return (
    typeof value === 'string' &&
    TASK_LUCIDE_ICONS.some((icon) => icon.id === value)
  );
}

export function sanitizeTaskCategory(raw: unknown): TaskCategoryId {
  return isTaskCategoryId(raw) ? raw : DEFAULT_TASK_CATEGORY;
}

export function sanitizeTaskIcon(raw: unknown): TaskIcon {
  if (typeof raw !== 'object' || raw === null) {
    return createDefaultTaskIcon();
  }
  const record = raw as Record<string, unknown>;
  if (record.kind === 'tactical' && isTacticalBadgeId(record.badgeId)) {
    return { kind: 'tactical', badgeId: record.badgeId };
  }
  if (record.kind === 'lucide' && isTaskLucideIconId(record.iconId)) {
    return { kind: 'lucide', iconId: record.iconId };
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
  return createDefaultTaskIcon();
}
