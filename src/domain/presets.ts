import { DEFAULT_CYCLE_ANCHOR_WEEK_START } from './schedule';
import type {
  DailyTimeWindow,
  RecurrenceRule,
  TaskCategoryId,
  TaskCompletionMode,
  TaskIcon,
  TemplateSubtaskDefinition,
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
  subtasks?: TemplateSubtaskDefinition[];
  recurrence: RecurrenceRule;
  timeWindow?: DailyTimeWindow;
  paused?: boolean;
}

export const BUILTIN_PRESET_GROUPS: readonly PresetGroupDefinition[] = [
  {
    id: 'daily',
    label: '每日必做',
    subtitle: '每日 00:00 服务器时间（UTC-2）重置的每日任务与计次任务',
  },
  {
    id: 'periodic',
    label: '周期 / 周常 / 月常',
    subtitle: '按星期、双日、双周、3 周竞技循环与月末自动排期的轮换活动与商店',
  },
] as const;

/**
 * Maps legacy English preset titles to their canonical Simplified Chinese titles
 * so existing saved tasks, Task Pool items, and custom templates migrate smoothly on load.
 */
export const LEGACY_PRESET_TITLE_MAP: Readonly<Record<string, string>> = {
  'Secret Tasks': '秘密任务',
  'Plunder Secret Tasks': '掠夺秘密任务',
  'Truck Dispatch': '军用卡车派遣',
  'Plunder Trucks': '掠夺卡车',
  'Radar Tasks': '雷达任务',
  'Alliance Tech Donation': '联盟科技捐献',
  'VIP Chest & Daily Store': 'VIP 宝箱与每日商店',
  'Crystal Boss': '水晶首领',
  'Code Boss': '代号首领',
  'Plunder Resources': '掠夺资源',
  'Event Store': '活动商店',
  '2x Free Stamina': '免费体力（2次）',
  'Doom Walker': '末日行者',
  'VS Daily Theme': '联盟对决（VS 每日主题）',
  "Marshall's Guard": '元帅守卫',
  'Zombie Invasion': '丧尸入侵',
  "General's Trial": '将军试炼',
  'Rampage Bosses': '狂暴首领',
  Doomsday: '末日降临',
  'Storm Arena': '风暴竞技场',
  '3v3 Brawl': '3v3 乱斗',
  'VIP Diamond Store': 'VIP 钻石商店',
  'Alliance & Campaign Store': '联盟与战役商店',
  'Honor Store': '荣耀商店',
};

export function migrateLegacyPresetTitle(title: string): string {
  return LEGACY_PRESET_TITLE_MAP[title] ?? title;
}

export const BUILTIN_LAST_WAR_PRESETS: readonly PresetTaskItem[] = [
  // Daily (11 curated items; 2 bundled with subtasks)
  {
    id: 'preset-secret-tasks',
    group: 'daily',
    title: '秘密任务',
    notes: '每日秘密任务发送、协助与抢夺（结合今日闪亮任务服务器）',
    category: 'daily',
    icon: { kind: 'tactical', badgeId: 'secret-task' },
    completionMode: { type: 'checkbox' },
    subtasks: [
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
    ],
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-military-trucks',
    group: 'daily',
    title: '军用卡车',
    notes: '每日军用卡车派遣与掠夺',
    category: 'daily',
    icon: { kind: 'tactical', badgeId: 'truck' },
    completionMode: { type: 'checkbox' },
    subtasks: [
      {
        title: '派遣军用卡车',
        completionMode: { type: 'counter', targetCount: 4 },
      },
      {
        title: '掠夺卡车',
        completionMode: { type: 'counter', targetCount: 4 },
      },
    ],
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-radar-tasks',
    group: 'daily',
    title: '雷达任务',
    notes: '清理雷达任务（VS 日前可适当囤积）',
    category: 'daily',
    icon: { kind: 'tactical', badgeId: 'radar' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-alliance-tech-donation',
    group: 'daily',
    title: '联盟科技捐献',
    notes: '每日联盟科技捐献',
    category: 'alliance',
    icon: { kind: 'lucide', iconId: 'users' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-vip-chest-daily-store',
    group: 'daily',
    title: 'VIP 宝箱与每日商店',
    notes: '领取 VIP 免费宝箱并检查每日商店',
    category: 'store',
    icon: { kind: 'tactical', badgeId: 'store' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-crystal-boss',
    group: 'daily',
    title: '水晶首领',
    notes: '每日水晶首领挑战',
    category: 'combat',
    icon: { kind: 'tactical', badgeId: 'crystal-boss' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-code-boss',
    group: 'daily',
    title: '代号首领',
    notes: '每日代号首领冲伤害领奖励',
    category: 'combat',
    icon: { kind: 'tactical', badgeId: 'code-boss' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-plunder-resources',
    group: 'daily',
    title: '掠夺资源',
    notes: '每日抢夺资源打满上限',
    category: 'combat',
    icon: { kind: 'lucide', iconId: 'swords' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-event-store',
    group: 'daily',
    title: '活动商店',
    notes: '检查活动商店每日限购道具',
    category: 'store',
    icon: { kind: 'tactical', badgeId: 'store' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-free-stamina',
    group: 'daily',
    title: '免费体力（2次）',
    notes: '每日领取 2 次免费体力',
    category: 'daily',
    icon: { kind: 'tactical', badgeId: 'stamina' },
    completionMode: { type: 'counter', targetCount: 2 },
    recurrence: { type: 'daily' },
  },
  {
    id: 'preset-doom-walker',
    group: 'daily',
    title: '末日行者',
    notes: '每日首杀末日行者领奖励',
    category: 'combat',
    icon: { kind: 'tactical', badgeId: 'doom-walker' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'daily' },
  },

  // Periodic / Weekly / Monthly (11 curated items)
  {
    id: 'preset-vs-daily-theme',
    group: 'periodic',
    title: '联盟对决（VS 每日主题）',
    notes: '周一至周六联盟对决冲箱',
    category: 'alliance',
    icon: { kind: 'tactical', badgeId: 'vs-duel' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'weekdays', weekdays: [1, 2, 3, 4, 5, 6] },
  },
  {
    id: 'preset-marshalls-guard',
    group: 'periodic',
    title: '元帅守卫',
    notes: '每 2 个游戏日一次联盟元帅守卫',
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
    title: '丧尸入侵',
    notes: '双周周三–周五轮换（与将军试炼交替）',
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
    title: '将军试炼',
    notes: '双周周三–周五轮换（与丧尸入侵交替）',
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
    title: '狂暴首领',
    notes: '双周周日活动（与丧尸入侵同周）',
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
    title: '末日降临',
    notes: '双周周日活动（与将军试炼同周）',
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
    title: '风暴竞技场',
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
    title: '3v3 乱斗',
    notes: '3 周竞技循环第 2–3 周（无资格角色可在编辑中暂停）',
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
    title: 'VIP 钻石商店',
    notes: '每周日刷新前清空 VIP 钻石商店必买项',
    category: 'store',
    icon: { kind: 'tactical', badgeId: 'store' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'weekdays', weekdays: [0] },
  },
  {
    id: 'preset-alliance-campaign-store',
    group: 'periodic',
    title: '联盟与战役商店',
    notes: '每周日刷新前兑换联盟商店与战役商店',
    category: 'store',
    icon: { kind: 'tactical', badgeId: 'store' },
    completionMode: { type: 'checkbox' },
    recurrence: { type: 'weekdays', weekdays: [0] },
  },
  {
    id: 'preset-honor-store',
    group: 'periodic',
    title: '荣耀商店',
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

function cloneTemplateSubtask(
  sub: TemplateSubtaskDefinition,
): TemplateSubtaskDefinition {
  return {
    title: sub.title,
    ...(sub.notes ? { notes: sub.notes } : {}),
    completionMode:
      sub.completionMode.type === 'counter'
        ? { type: 'counter', targetCount: sub.completionMode.targetCount }
        : { type: 'checkbox' },
  };
}

export function presetItemToTaskDefinition(
  item: PresetTaskItem,
): TemplateTaskDefinition {
  const subtasks =
    item.subtasks && item.subtasks.length > 0
      ? item.subtasks.map(cloneTemplateSubtask)
      : undefined;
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
    ...(subtasks ? { subtasks } : {}),
    recurrence: cloneRecurrenceRule(item.recurrence),
    ...(item.timeWindow ? { timeWindow: { ...item.timeWindow } } : {}),
    ...(item.paused !== undefined ? { paused: item.paused } : {}),
  };
}
