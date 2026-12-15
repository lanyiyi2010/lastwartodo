import type { GameDay } from './schedule';

export type ThemeMode = 'dark' | 'light';

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type PresetAvatarId =
  | 'commander'
  | 'tank'
  | 'aircraft'
  | 'missile'
  | 'radar'
  | 'flame'
  | 'crown'
  | 'star';

export type ProfileAvatar =
  | { kind: 'preset'; presetId: PresetAvatarId }
  | { kind: 'url'; url: string }
  | { kind: 'upload'; dataUrl: string };

export type TaskCategoryId =
  | 'daily'
  | 'combat'
  | 'alliance'
  | 'arena'
  | 'store'
  | 'event'
  | 'custom';

export type TacticalBadgeId =
  | 'secret-task'
  | 'truck'
  | 'radar'
  | 'crystal-boss'
  | 'code-boss'
  | 'doom-walker'
  | 'store'
  | 'arena'
  | 'vs-duel'
  | 'arms-race'
  | 'shiny-star'
  | 'stamina';

export type TaskLucideIconId =
  | 'shield'
  | 'swords'
  | 'flame'
  | 'crosshair'
  | 'trophy'
  | 'gift'
  | 'zap'
  | 'clock'
  | 'calendar'
  | 'star'
  | 'target'
  | 'flag'
  | 'coins'
  | 'package'
  | 'users'
  | 'wrench';

export type TaskIcon =
  | { kind: 'tactical'; badgeId: TacticalBadgeId }
  | { kind: 'lucide'; iconId: TaskLucideIconId }
  | { kind: 'url'; url: string }
  | { kind: 'upload'; dataUrl: string };

export type TaskCompletionMode =
  | { type: 'checkbox' }
  | { type: 'counter'; targetCount: number };

export type RecurrenceRule =
  | { type: 'daily' }
  | { type: 'weekdays'; weekdays: Weekday[] }
  | { type: 'everyNDays'; intervalDays: number; anchorGameDay: GameDay }
  | { type: 'dayOfMonth'; dayOfMonth: number }
  | { type: 'lastDayOfMonth' }
  | {
      type: 'weekOfCycle';
      cycleWeeks: number;
      activeWeeks: number[];
      weekdays?: Weekday[];
      anchorWeekStart?: GameDay;
    };

export interface DailyTimeWindow {
  /** HH:mm in Server Time (UTC-2) */
  startTime: string;
  /** HH:mm in Server Time (UTC-2) */
  endTime: string;
}

export interface EffectiveDateRange {
  startGameDay?: GameDay;
  endGameDay?: GameDay;
}

export interface ProfilePreferences {
  autoSinkCompleted: boolean;
  collapsedPanels: Record<string, boolean>;
}

export interface ProfileDraft {
  name: string;
  homeServerId?: number;
  avatar: ProfileAvatar;
}

export interface RecurringSubtask {
  id: string;
  title: string;
  notes?: string;
  completionMode: TaskCompletionMode;
}

export interface SubtaskDraft {
  id?: string;
  title: string;
  notes?: string;
  completionMode: TaskCompletionMode;
  seedProgress?: {
    completed?: boolean;
    counterValue?: number;
  };
}

export interface RecurringTaskDraft {
  title: string;
  notes?: string;
  category?: TaskCategoryId;
  icon?: TaskIcon;
  completionMode?: TaskCompletionMode;
  subtasks?: SubtaskDraft[];
  absorbTaskIds?: string[];
  recurrence?: RecurrenceRule;
  timeWindow?: DailyTimeWindow;
  effectiveRange?: EffectiveDateRange;
  paused?: boolean;
  /** Whether creating this task also captures/upserts it into the shared Task Pool (defaults to true) */
  captureToTaskPool?: boolean;
}

export interface RecurringTask {
  id: string;
  kind: 'recurring';
  title: string;
  notes?: string;
  category: TaskCategoryId;
  icon: TaskIcon;
  completionMode: TaskCompletionMode;
  subtasks?: RecurringSubtask[];
  recurrence: RecurrenceRule;
  timeWindow?: DailyTimeWindow;
  effectiveRange?: EffectiveDateRange;
  paused: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export type LimitedTaskArchiveReason = 'completed' | 'expired';

export interface LimitedTimeSubtask {
  id: string;
  title: string;
  notes?: string;
  completionMode: TaskCompletionMode;
  completed: boolean;
  counterValue: number;
}

export interface LimitedTimeTaskDraft {
  title: string;
  notes?: string;
  category?: TaskCategoryId;
  icon?: TaskIcon;
  completionMode?: TaskCompletionMode;
  subtasks?: SubtaskDraft[];
  absorbTaskIds?: string[];
  /** Explicit expiration instant in UTC ISO format */
  deadlineAt: string;
  /** Whether creating this task also captures/upserts it into the shared Task Pool (defaults to true) */
  captureToTaskPool?: boolean;
}

export interface LimitedTimeTask {
  id: string;
  kind: 'limited';
  title: string;
  notes?: string;
  category: TaskCategoryId;
  icon: TaskIcon;
  completionMode: TaskCompletionMode;
  subtasks?: LimitedTimeSubtask[];
  /** Explicit expiration instant in UTC ISO format */
  deadlineAt: string;
  /** Counter progress persisted across Game Days for Counter Task mode */
  counterValue: number;
  /** UTC ISO timestamp when completed */
  completedAt?: string;
  /** Game Day on which this Limited-Time Event Task was completed */
  completedGameDay?: GameDay;
  /** UTC ISO timestamp when archived (completed or expired) */
  archivedAt?: string;
  /** Reason archived */
  archiveReason?: LimitedTaskArchiveReason;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export type ProfileTask = RecurringTask | LimitedTimeTask;

export interface TemplateSubtaskDefinition {
  title: string;
  notes?: string;
  completionMode: TaskCompletionMode;
}

export type TemplateTaskDefinition =
  | {
      kind: 'recurring';
      title: string;
      notes?: string;
      category: TaskCategoryId;
      icon: TaskIcon;
      completionMode: TaskCompletionMode;
      subtasks?: TemplateSubtaskDefinition[];
      recurrence: RecurrenceRule;
      timeWindow?: DailyTimeWindow;
      effectiveRange?: EffectiveDateRange;
      paused?: boolean;
    }
  | {
      kind: 'limited';
      title: string;
      notes?: string;
      category: TaskCategoryId;
      icon: TaskIcon;
      completionMode: TaskCompletionMode;
      subtasks?: TemplateSubtaskDefinition[];
      deadlineAt: string;
    };

export type TaskPoolItem = TemplateTaskDefinition & {
  id: string;
  createdAt: string;
  updatedAt: string;
};

export interface CustomTemplate {
  id: string;
  name: string;
  description?: string;
  tasks: TemplateTaskDefinition[];
  createdAt: string;
  updatedAt: string;
}

export interface CustomTemplateDraft {
  name: string;
  description?: string;
  taskIds?: string[];
}

export type GoalCategoryId = 'hero' | 'building' | 'tech' | 'gear' | 'other';

export type GoalPresetIconId =
  | 'hero-star'
  | 'hq-base'
  | 'tech-lab'
  | 'gear-shield'
  | 'troop-tank'
  | 'troop-air'
  | 'troop-missile'
  | 'trophy';

export type GoalIcon =
  | { kind: 'preset'; presetId: GoalPresetIconId }
  | { kind: 'url'; url: string }
  | { kind: 'upload'; dataUrl: string };

export type GoalProgress =
  | { mode: 'none' }
  | { mode: 'numeric'; current: number; target: number; unit: string }
  | { mode: 'stars'; currentStars: number; targetStars: number };

export interface GoalDraft {
  title: string;
  category?: GoalCategoryId;
  icon?: GoalIcon;
  progress?: GoalProgress;
  targetDate?: string;
  notes?: string;
}

export interface Goal {
  id: string;
  title: string;
  category: GoalCategoryId;
  icon: GoalIcon;
  progress: GoalProgress;
  targetDate?: string;
  notes?: string;
  completed: boolean;
  completedAt?: string;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface DailyState {
  gameDay: GameDay;
  completedTaskIds: Record<string, boolean>;
  taskCounts: Record<string, number>;
}

export interface DailyHistoryEntry {
  gameDay: GameDay;
  completed: number;
  total: number;
  percentage: number;
}

export interface Profile {
  id: string;
  name: string;
  homeServerId?: number;
  watchedServers: WatchedServerSpec[];
  /** Per-watched-spec addition timestamps (keyed by watchedServerSpecKey) for tombstone-aware Safe Merge */
  watchedServersAddedAt?: Record<string, string>;
  avatar: ProfileAvatar;
  preferences: ProfilePreferences;
  tasks: ProfileTask[];
  goals: Goal[];
  dailyState: DailyState;
  history: DailyHistoryEntry[];
  updatedAt: string;
}

export interface SyncTombstones {
  profiles?: Record<string, string>;
  tasks?: Record<string, string>;
  goals?: Record<string, string>;
  watchedServers?: Record<string, string>;
  taskPool?: Record<string, string>;
  customTemplates?: Record<string, string>;
  serverCalibrations?: Record<string, string>;
}

export interface AppSettings {
  theme: ThemeMode;
  resetOffsetMinutes: number;
  /** Global anchor Monday Game Day representing Week 1 of N-week cycles (e.g. Storm Arena / 3v3 Brawl) */
  cycleAnchorWeekStart: GameDay;
  biWeeklyCalibration?: BiWeeklyCalibration;
}

export interface AppState {
  schemaVersion: number;
  updatedAt: string;
  activeProfileId: string;
  settings: AppSettings;
  profiles: Profile[];
  taskPool: TaskPoolItem[];
  customTemplates: CustomTemplate[];
  scopedServers: Record<string, ScopedServerRecord>;
  lastServerSyncAt?: string;
  tombstones?: SyncTombstones;
}

export interface DailyProgress {
  completed: number;
  total: number;
  percentage: number;
}

export type WatchedServerSpec =
  | { kind: 'single'; serverId: number }
  | { kind: 'range'; startServerId: number; endServerId: number };

/** 0 = Today (今日), 1 = Tomorrow (明天), 2 = In 2 days (后天) */
export type ShinyDayOffset = 0 | 1 | 2;

export type ServerManualCalibration =
  | {
      mode: 'createdGameDay';
      createdGameDay: GameDay;
      updatedAt: string;
    }
  | {
      mode: 'shinyOffset';
      anchorGameDay: GameDay;
      offsetDays: ShinyDayOffset;
      updatedAt: string;
    };

export type BiWeeklyCycleKind = 'zombie' | 'general';

export interface BiWeeklyCalibration {
  anchorWeekStart: GameDay;
  cycle: BiWeeklyCycleKind;
  updatedAt: string;
}

export interface ServerSeasonStart {
  season: number;
  startAt: string;
}

export interface ScopedServerRecord {
  serverId: number;
  createdAt?: string;
  seasonStarts?: ServerSeasonStart[];
  syncedAt?: string;
  source: 'cpt-hedge' | 'exchange' | 'manual';
  manualCalibration?: ServerManualCalibration;
  biWeeklyCalibration?: BiWeeklyCalibration;
  updatedAt: string;
}
