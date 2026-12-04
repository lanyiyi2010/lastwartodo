import { DEFAULT_CYCLE_ANCHOR_WEEK_START } from './schedule';
import type {
  DailyTimeWindow,
  RecurrenceRule,
  TaskCategoryId,
  TaskCompletionMode,
  TaskIcon,
  TemplateTaskDefinition,
} from './types';

export type PresetGroupId = 'daily' | 'periodic';

export interface PresetGroupDefinition {
  id: PresetGroupId;
  label: string;
  subtitle: string;
}

export interface PresetTaskItem {
  id: string;
  group: PresetGroupId;
  title: string;
  notes?: string;
  category: TaskCategoryId;
  icon: TaskIcon;
  completionMode: TaskCompletionMode;
  recurrence: RecurrenceRule;
  timeWindow?: DailyTimeWindow;
  paused?: boolean;
}

export const BUILTIN_PRESET_GROUPS: readonly PresetGroupDefinition[] = [
  {
    id: 'daily',
    label: '每日必做 (Daily)',
    subtitle: '每日 00:00 Server Time (UTC-2) 重置的每日任务与计次任务',
  },
  {
    id: 'periodic',
    label: '周期 / 周常 / 月常 (Periodic)',
    subtitle: '按星期、双日、双周、3 周竞技循环与月末自动排期的轮换活动与商店',
  },
] as const;

export const BUILTIN_LAST_WAR_PRESETS: readonly PresetTaskItem[] = [
  // Daily (13 curated items)
  {
    id: 'preset-secret-tasks',
    group: 'daily',
    title: 'Secret Tasks',
    notes: '每日 5 次秘密任务（优先刷金）',
    category: 'daily',
    icon: { kind: 'tactical', badgeId: 'secret-task' },
    completionMode: { type: 'counter', targetCount: 5 },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-plunder-secret-tasks',
    group: 'daily',
    title: 'Plunder Secret Tasks',
    notes: '每日 4 次掠夺秘密任务（结合今日 Shiny Task 服务器）',
    category: 'daily',
    icon: { kind: 'tactical', badgeId: 'shiny-star' },
    completionMode: { type: 'counter', targetCount: 4 },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-truck-dispatch',
    group: 'daily',
    title: 'Truck Dispatch',
    notes: '每日 4 次军用卡车派遣',
    category: 'daily',
    icon: { kind: 'tactical', badgeId: 'truck' },
    completionMode: { type: 'counter', targetCount: 4 },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-plunder-trucks',
    group: 'daily',
    title: 'Plunder Trucks',
    notes: '每日 4 次掠夺卡车',
    category: 'daily',
    icon: { kind: 'tactical', badgeId: 'truck' },
    completionMode: { type: 'counter', targetCount: 4 },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-radar-tasks',
    group: 'daily',
    title: 'Radar Tasks',
    notes: '清理雷达任务（VS 日前可适当囤积）',
    category: 'daily',
    icon: { kind: 'tactical', badgeId: 'radar' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-alliance-tech-donation',
    group: 'daily',
    title: 'Alliance Tech Donation',
    notes: '每日联盟科技捐献',
    category: 'alliance',
    icon: { kind: 'lucide', iconId: 'users' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-vip-chest-daily-store',
    group: 'daily',
    title: 'VIP Chest & Daily Store',
    notes: '领取 VIP 免费宝箱并检查每日商店',
    category: 'store',
    icon: { kind: 'tactical', badgeId: 'store' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-crystal-boss',
    group: 'daily',
    title: 'Crystal Boss',
    notes: '每日水晶 Boss 挑战',
    category: 'combat',
    icon: { kind: 'tactical', badgeId: 'crystal-boss' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-code-boss',
    group: 'daily',
    title: 'Code Boss',
    notes: '每日 Code Boss 冲伤害领奖励',
    category: 'combat',
    icon: { kind: 'tactical', badgeId: 'code-boss' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-plunder-resources',
    group: 'daily',
    title: 'Plunder Resources',
    notes: '每日抢夺资源打满上限',
    category: 'combat',
    icon: { kind: 'lucide', iconId: 'swords' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-event-store',
    group: 'daily',
    title: 'Event Store',
    notes: '检查活动商店每日限购道具',
    category: 'store',
    icon: { kind: 'tactical', badgeId: 'store' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-free-stamina',
    group: 'daily',
    title: '2x Free Stamina',
    notes: '每日领取 2 次免费体力',
    category: 'daily',
    icon: { kind: 'tactical', badgeId: 'stamina' },
    completionMode: { type: 'counter', targetCount: 2 },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-doom-walker',
    group: 'daily',
    title: 'Doom Walker',
    notes: '每日首杀 Doom Walker 领奖励',
    category: 'combat',
    icon: { kind: 'tactical', badgeId: 'doom-walker' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },

  // Periodic / Weekly / Monthly (11 curated items)
  {
    id: 'preset-vs-daily-theme',
    group: 'periodic',
    title: 'VS Daily Theme',
    notes: '周一至周六联盟对决冲箱',
    category: 'alliance',
    icon: { kind: 'tactical', badgeId: 'vs-duel' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'weekdays', weekdays: [1, 2, 3, 4, 5, 6] },
  },
  {
    id: 'preset-marshalls-guard',
    group: 'periodic',
    title: "Marshall's Guard",
    notes: '每 2 个 Game Day 一次联盟元帅守卫',
    category: 'alliance',
    icon: { kind: 'lucide', iconId: 'shield' },
    completionMode: { type: 'checkbox' },
    recurrence: {
      type: 'everyNDays',
      intervalDays: 2,
      anchorGameDay: DEFAULT_CYCLE_ANCHOR_WEEK_START,
    },
  },
  {
    id: 'preset-zombie-invasion',
    group: 'periodic',
    title: 'Zombie Invasion',
    notes: "双周周三–周五轮换（与 General's Trial 交替）",
    category: 'event',
    icon: { kind: 'lucide', iconId: 'flame' },
    completionMode: { type: 'checkbox' },
    recurrence: {
      type: 'weekOfCycle',
      cycleWeeks: 2,
      activeWeeks: [1],
      weekdays: [3, 4, 5],
    },
  },
  {
    id: 'preset-generals-trial',
    group: 'periodic',
    title: "General's Trial",
    notes: '双周周三–周五轮换（与 Zombie Invasion 交替）',
    category: 'event',
    icon: { kind: 'lucide', iconId: 'crosshair' },
    completionMode: { type: 'checkbox' },
    recurrence: {
      type: 'weekOfCycle',
      cycleWeeks: 2,
      activeWeeks: [2],
      weekdays: [3, 4, 5],
    },
  },
  {
    id: 'preset-rampage-bosses',
    group: 'periodic',
    title: 'Rampage Bosses',
    notes: '双周周日活动（与 Zombie Invasion 同周）',
    category: 'combat',
    icon: { kind: 'tactical', badgeId: 'crystal-boss' },
    completionMode: { type: 'checkbox' },
    recurrence: {
      type: 'weekOfCycle',
      cycleWeeks: 2,
      activeWeeks: [1],
      weekdays: [0],
    },
  },
  {
    id: 'preset-doomsday',
    group: 'periodic',
    title: 'Doomsday',
    notes: "双周周日活动（与 General's Trial 同周）",
    category: 'combat',
    icon: { kind: 'tactical', badgeId: 'doom-walker' },
    completionMode: { type: 'checkbox' },
    recurrence: {
      type: 'weekOfCycle',
      cycleWeeks: 2,
      activeWeeks: [2],
      weekdays: [0],
    },
  },
  {
    id: 'preset-storm-arena',
    group: 'periodic',
    title: 'Storm Arena',
    notes: '3 周竞技循环第 1 周',
    category: 'arena',
    icon: { kind: 'tactical', badgeId: 'arena' },
    completionMode: { type: 'checkbox' },
    recurrence: {
      type: 'weekOfCycle',
      cycleWeeks: 3,
      activeWeeks: [1],
    },
  },
  {
    id: 'preset-3v3-brawl',
    group: 'periodic',
    title: '3v3 Brawl',
    notes: '3 周竞技循环第 2–3 周（无资格角色可一键暂停）',
    category: 'arena',
    icon: { kind: 'tactical', badgeId: 'arena' },
    completionMode: { type: 'checkbox' },
    recurrence: {
      type: 'weekOfCycle',
      cycleWeeks: 3,
      activeWeeks: [2, 3],
    },
    paused: false,
  },
  {
    id: 'preset-vip-diamond-store',
    group: 'periodic',
    title: 'VIP Diamond Store',
    notes: '每周日刷新前清空 VIP 钻石商店必买项',
    category: 'store',
    icon: { kind: 'tactical', badgeId: 'store' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'weekdays', weekdays: [0] },
  },
  {
    id: 'preset-alliance-campaign-store',
    group: 'periodic',
    title: 'Alliance & Campaign Store',
    notes: '每周日刷新前兑换同盟商店与 Campaign 商店',
    category: 'store',
    icon: { kind: 'tactical', badgeId: 'store' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'weekdays', weekdays: [0] },
  },
  {
    id: 'preset-honor-store',
    group: 'periodic',
    title: 'Honor Store',
    notes: '每月最后一天清仓荣耀商店（自动适配 28/29/30/31 日）',
    category: 'store',
    icon: { kind: 'lucide', iconId: 'trophy' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'lastDayOfMonth' },
  },
] as const;

export function getPresetsByGroup(group: PresetGroupId): PresetTaskItem[] {
  return BUILTIN_LAST_WAR_PRESETS.filter((item) => item.group === group);
}

export function cloneRecurrenceRule(rule: RecurrenceRule): RecurrenceRule {
  switch (rule.type) {
    case 'daily':
      return { type: 'daily' };
    case 'weekdays':
      return { type: 'weekdays', weekdays: [...rule.weekdays] };
    case 'everyNDays':
      return {
        type: 'everyNDays',
        intervalDays: rule.intervalDays,
        anchorGameDay: rule.anchorGameDay,
      };
    case 'dayOfMonth':
      return { type: 'dayOfMonth', dayOfMonth: rule.dayOfMonth };
    case 'lastDayOfMonth':
      return { type: 'lastDayOfMonth' };
    case 'weekOfCycle':
      return {
        type: 'weekOfCycle',
        cycleWeeks: rule.cycleWeeks,
        activeWeeks: [...rule.activeWeeks],
        ...(rule.weekdays ? { weekdays: [...rule.weekdays] } : {}),
        ...(rule.anchorWeekStart ? { anchorWeekStart: rule.anchorWeekStart } : {}),
      };
  }
}

export function presetItemToTaskDefinition(
  item: PresetTaskItem,
): TemplateTaskDefinition {
  return {
    kind: 'recurring',
    title: item.title,
    ...(item.notes ? { notes: item.notes } : {}),
    category: item.category,
    icon: { ...item.icon },
    completionMode:
      item.completionMode.type === 'counter'
        ? { type: 'counter', targetCount: item.completionMode.targetCount }
        : { type: 'checkbox' },
    recurrence: cloneRecurrenceRule(item.recurrence),
    ...(item.timeWindow ? { timeWindow: { ...item.timeWindow } } : {}),
    ...(item.paused !== undefined ? { paused: item.paused } : {}),
  };
}
