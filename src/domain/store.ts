import type { StorageAdapter } from '../env/types';
import {
  createDefaultAvatar,
  parseServerId,
  sanitizeProfileAvatar,
} from './avatar';
import {
  BUILTIN_LAST_WAR_PRESETS,
  cloneRecurrenceRule,
  migrateLegacyPresetTitle,
  presetItemToTaskDefinition,
} from './presets';
import {
  DEFAULT_CYCLE_ANCHOR_WEEK_START,
  type GameDay,
  WEEKDAY_SHORT_LABELS,
  addGameDays,
  getGameDaySnapshot,
  getGameDayWeekday,
  getWeekStartMonday,
  isRecurringTaskScheduledForGameDay,
  isValidDailyTimeWindow,
  isValidGameDay,
  isValidIsoTimestamp,
} from './schedule';
import {
  DEFAULT_GOAL_CATEGORY,
  createDefaultGoalIcon,
  sanitizeGoalCategory,
  sanitizeGoalIcon,
  sanitizeGoalProgress,
  sanitizeGoalTargetDate,
} from './goals';
import {
  collectAllScopedServerIds,
  deduplicateWatchedServerSpecs,
  evaluateServerSnapshot,
  getBiWeeklyEventSchedule,
  getServerGameDay,
  MAX_WATCHED_RANGE_SPAN,
  watchedServerSpecKey,
} from './serverIntelligence';
import {
  createDefaultTaskIcon,
  DEFAULT_TASK_CATEGORY,
  sanitizeTaskCategory,
  sanitizeTaskIcon,
} from './taskAssets';
import type {
  AppSettings,
  AppState,
  BiWeeklyCalibration,
  BiWeeklyCycleKind,
  CustomTemplate,
  CustomTemplateDraft,
  DailyHistoryEntry,
  DailyProgress,
  DailyState,
  DailyTimeWindow,
  EffectiveDateRange,
  Goal,
  GoalDraft,
  GoalProgress,
  LimitedTaskArchiveReason,
  LimitedTimeSubtask,
  LimitedTimeTask,
  LimitedTimeTaskDraft,
  Profile,
  ProfileDraft,
  ProfilePreferences,
  ProfileTask,
  RecurrenceRule,
  RecurringSubtask,
  RecurringTask,
  RecurringTaskDraft,
  ScopedServerRecord,
  ServerManualCalibration,
  ServerSeasonStart,
  ShinyDayOffset,
  SubtaskDraft,
  SyncTombstones,
  TaskCompletionMode,
  TaskPoolItem,
  TemplateSubtaskDefinition,
  TemplateTaskDefinition,
  ThemeMode,
  WatchedServerSpec,
  Weekday,
} from './types';

export const SCHEMA_VERSION = 1;
export const STORAGE_KEY = 'lastwar-todo:state:v1';
export const DEFAULT_PROFILE_ID = 'profile-default';
export const DEFAULT_PROFILE_NAME = '主号指挥官';
export const MAX_HISTORY_DAYS = 7;

export const MIN_RESET_OFFSET_MINUTES = -720;
export const MAX_RESET_OFFSET_MINUTES = 720;
export const MIN_COUNTER_TARGET = 1;
export const MAX_COUNTER_TARGET = 999;
export const DEFAULT_COUNTER_TARGET = 5;

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function createSubtaskId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sub_${crypto.randomUUID()}`;
  }
  return `sub_${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function clampResetOffsetMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) {
    return 0;
  }
  return Math.max(
    MIN_RESET_OFFSET_MINUTES,
    Math.min(MAX_RESET_OFFSET_MINUTES, Math.round(minutes)),
  );
}

function clampCounterTarget(target: number): number {
  if (!Number.isFinite(target)) {
    return DEFAULT_COUNTER_TARGET;
  }
  return Math.max(
    MIN_COUNTER_TARGET,
    Math.min(MAX_COUNTER_TARGET, Math.round(target)),
  );
}

function normalizeTheme(value: unknown): ThemeMode {
  return value === 'light' ? 'light' : 'dark';
}

function sanitizeCycleAnchorWeekStart(value: unknown): GameDay {
  if (isValidGameDay(value)) {
    return getWeekStartMonday(value);
  }
  return DEFAULT_CYCLE_ANCHOR_WEEK_START;
}

function createDefaultPreferences(): ProfilePreferences {
  return {
    autoSinkCompleted: false,
    collapsedPanels: {},
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function sanitizeWeekdays(raw: unknown): Weekday[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const set = new Set<Weekday>();
  for (const item of raw) {
    if (
      typeof item === 'number' &&
      Number.isInteger(item) &&
      item >= 0 &&
      item <= 6
    ) {
      set.add(item as Weekday);
    }
  }
  return [...set].sort((a, b) => a - b);
}

export function sanitizeRecurrenceRule(
  raw: unknown,
  fallbackGameDay: GameDay,
): RecurrenceRule {
  if (!isRecord(raw) || typeof raw.type !== 'string') {
    return { type: 'daily' };
  }

  switch (raw.type) {
    case 'daily':
      return { type: 'daily' };
    case 'weekdays': {
      const weekdays = sanitizeWeekdays(raw.weekdays);
      return {
        type: 'weekdays',
        weekdays: weekdays.length > 0 ? weekdays : [1, 2, 3, 4, 5, 6],
      };
    }
    case 'everyNDays': {
      const rawInterval =
        typeof raw.intervalDays === 'number' && Number.isFinite(raw.intervalDays)
          ? Math.round(raw.intervalDays)
          : 2;
      const intervalDays = Math.max(1, Math.min(365, rawInterval));
      const anchorGameDay = isValidGameDay(raw.anchorGameDay)
        ? raw.anchorGameDay
        : fallbackGameDay;
      return {
        type: 'everyNDays',
        intervalDays,
        anchorGameDay,
      };
    }
    case 'dayOfMonth': {
      const rawDay =
        typeof raw.dayOfMonth === 'number' && Number.isFinite(raw.dayOfMonth)
          ? Math.round(raw.dayOfMonth)
          : 1;
      const dayOfMonth = Math.max(1, Math.min(31, rawDay));
      return {
        type: 'dayOfMonth',
        dayOfMonth,
      };
    }
    case 'lastDayOfMonth':
      return { type: 'lastDayOfMonth' };
    case 'weekOfCycle': {
      const rawCycle =
        typeof raw.cycleWeeks === 'number' && Number.isFinite(raw.cycleWeeks)
          ? Math.round(raw.cycleWeeks)
          : 3;
      const cycleWeeks = Math.max(2, Math.min(52, rawCycle));
      const rawActive = Array.isArray(raw.activeWeeks) ? raw.activeWeeks : [];
      const activeSet = new Set<number>();
      for (const week of rawActive) {
        if (
          typeof week === 'number' &&
          Number.isInteger(week) &&
          week >= 1 &&
          week <= cycleWeeks
        ) {
          activeSet.add(week);
        }
      }
      const activeWeeks =
        activeSet.size > 0 ? [...activeSet].sort((a, b) => a - b) : [1];
      const weekdays = sanitizeWeekdays(raw.weekdays);
      const anchorWeekStart = isValidGameDay(raw.anchorWeekStart)
        ? getWeekStartMonday(raw.anchorWeekStart)
        : undefined;
      return {
        type: 'weekOfCycle',
        cycleWeeks,
        activeWeeks,
        ...(weekdays.length > 0 ? { weekdays } : {}),
        ...(anchorWeekStart ? { anchorWeekStart } : {}),
      };
    }
    default:
      return { type: 'daily' };
  }
}

export function sanitizeCompletionMode(raw: unknown): TaskCompletionMode {
  if (!isRecord(raw) || raw.type !== 'counter') {
    return { type: 'checkbox' };
  }
  const targetCount = clampCounterTarget(
    typeof raw.targetCount === 'number' ? raw.targetCount : DEFAULT_COUNTER_TARGET,
  );
  return { type: 'counter', targetCount };
}

function sanitizeBaseSubtaskItem(
  raw: unknown,
  seenIds: Set<string>,
): RecurringSubtask | null {
  if (!isRecord(raw) || typeof raw.title !== 'string') {
    return null;
  }
  const title = raw.title.trim();
  if (!title) {
    return null;
  }
  const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
  let id = rawId && !seenIds.has(rawId) ? rawId : createSubtaskId();
  while (seenIds.has(id)) {
    id = createSubtaskId();
  }
  seenIds.add(id);

  const notes =
    typeof raw.notes === 'string' && raw.notes.trim() ? raw.notes.trim() : undefined;

  return {
    id,
    title,
    ...(notes ? { notes } : {}),
    completionMode: sanitizeCompletionMode(raw.completionMode),
  };
}

function normalizeRecurringSubtasks(raw: unknown): RecurringSubtask[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const seenIds = new Set<string>();
  const result: RecurringSubtask[] = [];
  for (const item of raw) {
    const base = sanitizeBaseSubtaskItem(item, seenIds);
    if (base) {
      result.push(base);
    }
  }
  return result.length > 0 ? result : undefined;
}

function normalizeTemplateSubtasks(
  raw: unknown,
): TemplateSubtaskDefinition[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const result: TemplateSubtaskDefinition[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item.title !== 'string') {
      continue;
    }
    const title = item.title.trim();
    if (!title) {
      continue;
    }
    const notes =
      typeof item.notes === 'string' && item.notes.trim() ? item.notes.trim() : undefined;
    result.push({
      title,
      ...(notes ? { notes } : {}),
      completionMode: sanitizeCompletionMode(item.completionMode),
    });
  }
  return result.length > 0 ? result : undefined;
}

function cloneTemplateSubtasks(
  subtasks?: readonly TemplateSubtaskDefinition[],
): TemplateSubtaskDefinition[] | undefined {
  if (!subtasks || subtasks.length === 0) {
    return undefined;
  }
  const cloned: TemplateSubtaskDefinition[] = [];
  for (const sub of subtasks) {
    const title = sub.title.trim();
    if (!title) {
      continue;
    }
    const notes = sub.notes?.trim() ? sub.notes.trim() : undefined;
    cloned.push({
      title,
      ...(notes ? { notes } : {}),
      completionMode: sanitizeCompletionMode(sub.completionMode),
    });
  }
  return cloned.length > 0 ? cloned : undefined;
}

function clampSubtaskProgress(
  completionMode: TaskCompletionMode,
  rawCompleted: unknown,
  rawCounterValue: unknown,
): { completed: boolean; counterValue: number } {
  if (completionMode.type === 'counter') {
    const parsed =
      typeof rawCounterValue === 'number' &&
      Number.isFinite(rawCounterValue) &&
      rawCounterValue > 0
        ? Math.floor(rawCounterValue)
        : 0;
    const counterValue = Math.min(parsed, completionMode.targetCount);
    return {
      completed: counterValue >= completionMode.targetCount,
      counterValue,
    };
  }
  return {
    completed: Boolean(rawCompleted),
    counterValue: 0,
  };
}

function materializeRecurringSubtasks(
  raw: unknown,
  existingSubtasks: readonly RecurringSubtask[] | undefined,
  completedTaskIds: Record<string, boolean>,
  taskCounts: Record<string, number>,
): RecurringSubtask[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const existingIds = new Set((existingSubtasks ?? []).map((sub) => sub.id));
  const seenIds = new Set<string>();
  const result: RecurringSubtask[] = [];

  for (const item of raw) {
    const base = sanitizeBaseSubtaskItem(item, seenIds);
    if (!base) {
      continue;
    }
    result.push(base);

    const record = item as Record<string, unknown>;
    const seed = isRecord(record.seedProgress) ? record.seedProgress : undefined;
    if (seed && !existingIds.has(base.id)) {
      const progress = clampSubtaskProgress(
        base.completionMode,
        seed.completed,
        seed.counterValue,
      );
      if (base.completionMode.type === 'counter') {
        if (progress.counterValue > 0) {
          taskCounts[base.id] = progress.counterValue;
        } else {
          delete taskCounts[base.id];
        }
        delete completedTaskIds[base.id];
      } else {
        if (progress.completed) {
          completedTaskIds[base.id] = true;
        } else {
          delete completedTaskIds[base.id];
        }
        delete taskCounts[base.id];
      }
    }
  }

  return result.length > 0 ? result : undefined;
}

function normalizeLimitedTimeSubtasks(
  raw: unknown,
  existingSubtasks?: readonly LimitedTimeSubtask[],
): LimitedTimeSubtask[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const existingById = new Map((existingSubtasks ?? []).map((sub) => [sub.id, sub]));
  const seenIds = new Set<string>();
  const result: LimitedTimeSubtask[] = [];

  for (const item of raw) {
    const base = sanitizeBaseSubtaskItem(item, seenIds);
    if (!base) {
      continue;
    }

    const record = item as Record<string, unknown>;
    const existing = existingById.get(base.id);
    const seed = isRecord(record.seedProgress) ? record.seedProgress : undefined;

    let progress: { completed: boolean; counterValue: number };
    if (existing) {
      if (existing.completionMode.type === base.completionMode.type) {
        progress = clampSubtaskProgress(
          base.completionMode,
          existing.completed,
          existing.counterValue,
        );
      } else {
        progress = { completed: false, counterValue: 0 };
      }
    } else if (seed) {
      progress = clampSubtaskProgress(
        base.completionMode,
        seed.completed,
        seed.counterValue,
      );
    } else {
      progress = clampSubtaskProgress(
        base.completionMode,
        record.completed,
        record.counterValue,
      );
    }

    result.push({
      ...base,
      completed: progress.completed,
      counterValue: progress.counterValue,
    });
  }

  return result.length > 0 ? result : undefined;
}

export function sanitizeTimeWindow(raw: unknown): DailyTimeWindow | undefined {
  if (!isRecord(raw)) {
    return undefined;
  }
  const candidate: DailyTimeWindow = {
    startTime: typeof raw.startTime === 'string' ? raw.startTime.trim() : '',
    endTime: typeof raw.endTime === 'string' ? raw.endTime.trim() : '',
  };
  return isValidDailyTimeWindow(candidate) ? candidate : undefined;
}

export function sanitizeEffectiveRange(
  raw: unknown,
): EffectiveDateRange | undefined {
  if (!isRecord(raw)) {
    return undefined;
  }
  const startGameDay = isValidGameDay(raw.startGameDay)
    ? raw.startGameDay
    : undefined;
  const endGameDay = isValidGameDay(raw.endGameDay)
    ? raw.endGameDay
    : undefined;
  if (!startGameDay && !endGameDay) {
    return undefined;
  }
  if (startGameDay && endGameDay && startGameDay > endGameDay) {
    return { startGameDay, endGameDay: startGameDay };
  }
  return {
    ...(startGameDay ? { startGameDay } : {}),
    ...(endGameDay ? { endGameDay } : {}),
  };
}

function sanitizeWatchedServers(raw: unknown): WatchedServerSpec[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const specs: WatchedServerSpec[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item.kind !== 'string') {
      continue;
    }
    if (item.kind === 'single') {
      const serverId = parseServerId(
        typeof item.serverId === 'number' || typeof item.serverId === 'string'
          ? item.serverId
          : undefined,
      );
      if (serverId !== undefined) {
        specs.push({ kind: 'single', serverId });
      }
    } else if (item.kind === 'range') {
      const a = parseServerId(
        typeof item.startServerId === 'number' || typeof item.startServerId === 'string'
          ? item.startServerId
          : undefined,
      );
      const b = parseServerId(
        typeof item.endServerId === 'number' || typeof item.endServerId === 'string'
          ? item.endServerId
          : undefined,
      );
      if (a !== undefined && b !== undefined) {
        const startServerId = Math.min(a, b);
        const endServerId = Math.min(
          Math.max(a, b),
          startServerId + MAX_WATCHED_RANGE_SPAN - 1,
        );
        if (startServerId === endServerId) {
          specs.push({ kind: 'single', serverId: startServerId });
        } else {
          specs.push({ kind: 'range', startServerId, endServerId });
        }
      }
    }
  }
  return deduplicateWatchedServerSpecs(specs);
}

function sanitizeManualCalibration(
  raw: unknown,
  fallbackIso: string,
): ServerManualCalibration | undefined {
  if (!isRecord(raw) || typeof raw.mode !== 'string') {
    return undefined;
  }
  const updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : fallbackIso;
  if (raw.mode === 'createdGameDay' && isValidGameDay(raw.createdGameDay)) {
    return {
      mode: 'createdGameDay',
      createdGameDay: raw.createdGameDay,
      updatedAt,
    };
  }
  if (
    raw.mode === 'shinyOffset' &&
    isValidGameDay(raw.anchorGameDay) &&
    (raw.offsetDays === 0 || raw.offsetDays === 1 || raw.offsetDays === 2)
  ) {
    return {
      mode: 'shinyOffset',
      anchorGameDay: raw.anchorGameDay,
      offsetDays: raw.offsetDays as ShinyDayOffset,
      updatedAt,
    };
  }
  return undefined;
}

function sanitizeBiWeeklyCalibration(
  raw: unknown,
  fallbackIso: string,
): BiWeeklyCalibration | undefined {
  if (!isRecord(raw)) {
    return undefined;
  }
  if (
    !isValidGameDay(raw.anchorWeekStart) ||
    (raw.cycle !== 'zombie' && raw.cycle !== 'general')
  ) {
    return undefined;
  }
  const updatedAt = isValidIsoTimestamp(raw.updatedAt)
    ? raw.updatedAt
    : fallbackIso;
  return {
    anchorWeekStart: getWeekStartMonday(raw.anchorWeekStart),
    cycle: raw.cycle,
    updatedAt,
  };
}

function sanitizeSeasonStarts(raw: unknown): ServerSeasonStart[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const entries: ServerSeasonStart[] = [];
  for (const item of raw) {
    if (
      isRecord(item) &&
      typeof item.season === 'number' &&
      Number.isInteger(item.season) &&
      item.season >= 0 &&
      item.season <= 20 &&
      typeof item.startAt === 'string' &&
      !Number.isNaN(new Date(item.startAt).getTime())
    ) {
      entries.push({ season: item.season, startAt: item.startAt });
    }
  }
  return entries.length > 0 ? entries : undefined;
}

function sanitizeScopedServers(
  raw: unknown,
  fallbackIso: string,
): Record<string, ScopedServerRecord> {
  if (!isRecord(raw)) {
    return {};
  }
  const result: Record<string, ScopedServerRecord> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!isRecord(value)) {
      continue;
    }
    const serverId = parseServerId(
      typeof value.serverId === 'number' || typeof value.serverId === 'string'
        ? value.serverId
        : key,
    );
    if (serverId === undefined) {
      continue;
    }
    const createdAt =
      typeof value.createdAt === 'string' && !Number.isNaN(new Date(value.createdAt).getTime())
        ? value.createdAt
        : undefined;
    const seasonStarts = sanitizeSeasonStarts(value.seasonStarts);
    const syncedAt =
      typeof value.syncedAt === 'string' && !Number.isNaN(new Date(value.syncedAt).getTime())
        ? value.syncedAt
        : undefined;
    const manualCalibration = sanitizeManualCalibration(
      value.manualCalibration,
      fallbackIso,
    );
    const biWeeklyCalibration = sanitizeBiWeeklyCalibration(
      value.biWeeklyCalibration,
      fallbackIso,
    );
    if (!createdAt && !manualCalibration && !biWeeklyCalibration) {
      continue;
    }
    result[String(serverId)] = {
      serverId,
      ...(createdAt ? { createdAt } : {}),
      ...(seasonStarts ? { seasonStarts } : {}),
      ...(syncedAt ? { syncedAt } : {}),
      source:
        value.source === 'cpt-hedge' || value.source === 'exchange'
          ? value.source
          : 'manual',
      ...(manualCalibration ? { manualCalibration } : {}),
      ...(biWeeklyCalibration ? { biWeeklyCalibration } : {}),
      updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : fallbackIso,
    };
  }
  return result;
}

function sanitizeTimestampMap(raw: unknown): Record<string, string> | undefined {
  if (!isRecord(raw)) {
    return undefined;
  }
  const result: Record<string, string> = {};
  let hasAny = false;
  for (const [key, value] of Object.entries(raw)) {
    if (!key.trim() || !isValidIsoTimestamp(value)) {
      continue;
    }
    result[key] = new Date(Date.parse(value)).toISOString();
    hasAny = true;
  }
  return hasAny ? result : undefined;
}

export function sanitizeSyncTombstones(raw: unknown): SyncTombstones | undefined {
  if (!isRecord(raw)) {
    return undefined;
  }
  const profiles = sanitizeTimestampMap(raw.profiles);
  const tasks = sanitizeTimestampMap(raw.tasks);
  const goals = sanitizeTimestampMap(raw.goals);
  const watchedServers = sanitizeTimestampMap(raw.watchedServers);
  const taskPool = sanitizeTimestampMap(raw.taskPool);
  const customTemplates = sanitizeTimestampMap(raw.customTemplates);
  const serverCalibrations = sanitizeTimestampMap(raw.serverCalibrations);

  if (
    !profiles &&
    !tasks &&
    !goals &&
    !watchedServers &&
    !taskPool &&
    !customTemplates &&
    !serverCalibrations
  ) {
    return undefined;
  }

  return {
    ...(profiles ? { profiles } : {}),
    ...(tasks ? { tasks } : {}),
    ...(goals ? { goals } : {}),
    ...(watchedServers ? { watchedServers } : {}),
    ...(taskPool ? { taskPool } : {}),
    ...(customTemplates ? { customTemplates } : {}),
    ...(serverCalibrations ? { serverCalibrations } : {}),
  };
}

function recordTombstones(
  existing: SyncTombstones | undefined,
  bucket: keyof SyncTombstones,
  keys: readonly string[],
  deletedAtIso: string,
): SyncTombstones | undefined {
  if (keys.length === 0) {
    return existing;
  }
  const nextBucket: Record<string, string> = { ...(existing?.[bucket] ?? {}) };
  for (const key of keys) {
    nextBucket[key] = deletedAtIso;
  }
  return {
    ...(existing ?? {}),
    [bucket]: nextBucket,
  };
}

function clearTombstones(
  existing: SyncTombstones | undefined,
  bucket: keyof SyncTombstones,
  keys: readonly string[],
): SyncTombstones | undefined {
  if (!existing || !existing[bucket] || keys.length === 0) {
    return existing;
  }
  let changed = false;
  const nextBucket: Record<string, string> = { ...existing[bucket] };
  for (const key of keys) {
    if (key in nextBucket) {
      delete nextBucket[key];
      changed = true;
    }
  }
  if (!changed) {
    return existing;
  }
  const next: SyncTombstones = { ...existing };
  if (Object.keys(nextBucket).length > 0) {
    next[bucket] = nextBucket;
  } else {
    delete next[bucket];
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function withUpdatedTombstones(
  state: AppState,
  nextTombstones: SyncTombstones | undefined,
): AppState {
  if (nextTombstones) {
    return { ...state, tombstones: nextTombstones };
  }
  if (!state.tombstones) {
    return state;
  }
  const { tombstones: _removed, ...rest } = state;
  return rest;
}

function normalizeProfileDraft(draft: ProfileDraft): ProfileDraft | null {
  const name = draft.name.trim();
  if (!name) {
    return null;
  }
  return {
    name,
    homeServerId: parseServerId(draft.homeServerId),
    avatar: sanitizeProfileAvatar(draft.avatar),
  };
}

export function createInitialState(now: Date): AppState {
  const nowIso = now.toISOString();
  const { gameDay } = getGameDaySnapshot(now, { resetOffsetMinutes: 0 });

  const defaultProfile: Profile = {
    id: DEFAULT_PROFILE_ID,
    name: DEFAULT_PROFILE_NAME,
    watchedServers: [],
    avatar: createDefaultAvatar('commander'),
    preferences: createDefaultPreferences(),
    tasks: [],
    goals: [],
    dailyState: {
      gameDay,
      completedTaskIds: {},
      taskCounts: {},
    },
    history: [],
    updatedAt: nowIso,
  };

  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: nowIso,
    activeProfileId: defaultProfile.id,
    settings: {
      theme: 'dark',
      resetOffsetMinutes: 0,
      cycleAnchorWeekStart: DEFAULT_CYCLE_ANCHOR_WEEK_START,
    },
    profiles: [defaultProfile],
    taskPool: [],
    customTemplates: [],
    scopedServers: {},
  };
}

function sanitizePreferences(raw: unknown): ProfilePreferences {
  if (!isRecord(raw)) {
    return createDefaultPreferences();
  }
  const collapsedPanels: Record<string, boolean> = {};
  if (isRecord(raw.collapsedPanels)) {
    for (const [panelKey, value] of Object.entries(raw.collapsedPanels)) {
      if (typeof value === 'boolean') {
        collapsedPanels[panelKey] = value;
      }
    }
  }
  return {
    autoSinkCompleted: Boolean(raw.autoSinkCompleted),
    collapsedPanels,
  };
}

function sanitizeHistory(raw: unknown): DailyHistoryEntry[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const byGameDay = new Map<GameDay, DailyHistoryEntry>();
  for (const item of raw) {
    if (!isRecord(item) || !isValidGameDay(item.gameDay)) {
      continue;
    }
    const total =
      typeof item.total === 'number' && Number.isFinite(item.total) && item.total >= 0
        ? Math.floor(item.total)
        : 0;
    const completed =
      typeof item.completed === 'number' &&
      Number.isFinite(item.completed) &&
      item.completed >= 0
        ? Math.min(total, Math.floor(item.completed))
        : 0;
    const percentage =
      total > 0
        ? Math.round((completed / total) * 100)
        : typeof item.percentage === 'number' && Number.isFinite(item.percentage)
          ? Math.max(0, Math.min(100, Math.round(item.percentage)))
          : 0;
    byGameDay.set(item.gameDay, {
      gameDay: item.gameDay,
      completed,
      total,
      percentage,
    });
  }
  return [...byGameDay.values()]
    .sort((a, b) => a.gameDay.localeCompare(b.gameDay))
    .slice(-MAX_HISTORY_DAYS);
}

function sanitizeArchiveReason(raw: unknown): LimitedTaskArchiveReason | undefined {
  if (raw === 'completed' || raw === 'expired') {
    return raw;
  }
  return undefined;
}

function sanitizeTask(
  raw: unknown,
  index: number,
  fallbackGameDay: GameDay,
  fallbackIso: string,
): ProfileTask | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.title !== 'string') {
    return null;
  }
  const trimmedTitle = raw.title.trim();
  if (!trimmedTitle) {
    return null;
  }
  const title = migrateLegacyPresetTitle(trimmedTitle);
  const notes =
    typeof raw.notes === 'string' && raw.notes.trim() ? raw.notes.trim() : undefined;

  if (raw.kind === 'limited') {
    if (!isValidIsoTimestamp(raw.deadlineAt)) {
      return null;
    }
    const completionMode = sanitizeCompletionMode(raw.completionMode);
    const limitedSubtasks = normalizeLimitedTimeSubtasks(raw.subtasks);
    const rawCounter =
      typeof raw.counterValue === 'number' &&
      Number.isFinite(raw.counterValue) &&
      raw.counterValue > 0
        ? Math.floor(raw.counterValue)
        : 0;
    const counterValue =
      !limitedSubtasks && completionMode.type === 'counter'
        ? Math.min(rawCounter, completionMode.targetCount)
        : 0;
    let completedAt = isValidIsoTimestamp(raw.completedAt)
      ? new Date(Date.parse(raw.completedAt)).toISOString()
      : undefined;
    let completedGameDay = isValidGameDay(raw.completedGameDay)
      ? raw.completedGameDay
      : undefined;
    const archivedAt = isValidIsoTimestamp(raw.archivedAt)
      ? new Date(Date.parse(raw.archivedAt)).toISOString()
      : undefined;

    if (limitedSubtasks) {
      const allCompleted = limitedSubtasks.every((sub) => sub.completed);
      if (allCompleted) {
        completedAt = completedAt ?? fallbackIso;
        completedGameDay = completedGameDay ?? fallbackGameDay;
      } else {
        completedAt = undefined;
        completedGameDay = undefined;
      }
    }

    const archiveReason = archivedAt
      ? sanitizeArchiveReason(raw.archiveReason) ??
        (completedAt ? 'completed' : 'expired')
      : undefined;

    return {
      id: raw.id,
      kind: 'limited',
      title,
      notes,
      category: sanitizeTaskCategory(raw.category),
      icon: sanitizeTaskIcon(raw.icon),
      completionMode,
      ...(limitedSubtasks ? { subtasks: limitedSubtasks } : {}),
      deadlineAt: new Date(Date.parse(raw.deadlineAt)).toISOString(),
      counterValue,
      ...(completedAt ? { completedAt } : {}),
      ...(completedGameDay ? { completedGameDay } : {}),
      ...(archivedAt ? { archivedAt } : {}),
      ...(archiveReason ? { archiveReason } : {}),
      order: typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : index,
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : fallbackIso,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : fallbackIso,
    };
  }

  const recurringSubtasks = normalizeRecurringSubtasks(raw.subtasks);

  return {
    id: raw.id,
    kind: 'recurring',
    title,
    notes,
    category: sanitizeTaskCategory(raw.category),
    icon: sanitizeTaskIcon(raw.icon),
    completionMode: sanitizeCompletionMode(raw.completionMode),
    ...(recurringSubtasks ? { subtasks: recurringSubtasks } : {}),
    recurrence: sanitizeRecurrenceRule(raw.recurrence, fallbackGameDay),
    timeWindow: sanitizeTimeWindow(raw.timeWindow),
    effectiveRange: sanitizeEffectiveRange(raw.effectiveRange),
    paused: Boolean(raw.paused),
    order: typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : index,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : fallbackIso,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : fallbackIso,
  };
}

function sanitizeGoal(
  raw: unknown,
  index: number,
  fallbackIso: string,
): Goal | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.title !== 'string') {
    return null;
  }
  const title = raw.title.trim();
  if (!title) {
    return null;
  }
  const notes =
    typeof raw.notes === 'string' && raw.notes.trim() ? raw.notes.trim() : undefined;
  const completed = Boolean(raw.completed);
  const completedAt =
    completed && typeof raw.completedAt === 'string' && raw.completedAt.trim()
      ? raw.completedAt
      : completed
        ? fallbackIso
        : undefined;

  return {
    id: raw.id,
    title,
    category: sanitizeGoalCategory(raw.category),
    icon: sanitizeGoalIcon(raw.icon),
    progress: sanitizeGoalProgress(raw.progress),
    targetDate: sanitizeGoalTargetDate(raw.targetDate),
    notes,
    completed,
    completedAt,
    order: typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : index,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : fallbackIso,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : fallbackIso,
  };
}

function sanitizeProfile(
  raw: unknown,
  fallbackGameDay: GameDay,
  fallbackIso: string,
): Profile | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.name !== 'string') {
    return null;
  }

  const rawDaily = isRecord(raw.dailyState) ? raw.dailyState : {};
  const gameDay = isValidGameDay(rawDaily.gameDay) ? rawDaily.gameDay : fallbackGameDay;

  const rawTasks = Array.isArray(raw.tasks) ? raw.tasks : [];
  const tasks = rawTasks
    .map((task, idx) => sanitizeTask(task, idx, gameDay, fallbackIso))
    .filter((task): task is ProfileTask => task !== null);

  const rawGoals = Array.isArray(raw.goals) ? raw.goals : [];
  const goals = rawGoals
    .map((goal, idx) => sanitizeGoal(goal, idx, fallbackIso))
    .filter((goal): goal is Goal => goal !== null);

  const completedTaskIds: Record<string, boolean> = {};
  if (isRecord(rawDaily.completedTaskIds)) {
    for (const [taskId, value] of Object.entries(rawDaily.completedTaskIds)) {
      if (value === true) {
        completedTaskIds[taskId] = true;
      }
    }
  }

  const taskCounts: Record<string, number> = {};
  if (isRecord(rawDaily.taskCounts)) {
    for (const [taskId, value] of Object.entries(rawDaily.taskCounts)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        taskCounts[taskId] = Math.floor(value);
      }
    }
  }

  const homeServerId = parseServerId(
    typeof raw.homeServerId === 'number' || typeof raw.homeServerId === 'string'
      ? raw.homeServerId
      : undefined,
  );

  const watchedServers = sanitizeWatchedServers(raw.watchedServers);
  const rawWatchedAddedAt = sanitizeTimestampMap(raw.watchedServersAddedAt);
  let watchedServersAddedAt: Record<string, string> | undefined;
  if (rawWatchedAddedAt && watchedServers.length > 0) {
    const validKeys = new Set(watchedServers.map(watchedServerSpecKey));
    const filtered: Record<string, string> = {};
    for (const [k, ts] of Object.entries(rawWatchedAddedAt)) {
      if (validKeys.has(k)) {
        filtered[k] = ts;
      }
    }
    if (Object.keys(filtered).length > 0) {
      watchedServersAddedAt = filtered;
    }
  }

  return {
    id: raw.id,
    name: raw.name.trim() || DEFAULT_PROFILE_NAME,
    homeServerId,
    watchedServers,
    ...(watchedServersAddedAt ? { watchedServersAddedAt } : {}),
    avatar: sanitizeProfileAvatar(raw.avatar),
    preferences: sanitizePreferences(raw.preferences),
    tasks,
    goals,
    dailyState: {
      gameDay,
      completedTaskIds,
      taskCounts,
    },
    history: sanitizeHistory(raw.history),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : fallbackIso,
  };
}

function upsertHistoryEntry(
  history: readonly DailyHistoryEntry[],
  entry: DailyHistoryEntry,
): DailyHistoryEntry[] {
  const map = new Map<GameDay, DailyHistoryEntry>();
  for (const item of history) {
    map.set(item.gameDay, item);
  }
  map.set(entry.gameDay, entry);
  return [...map.values()]
    .sort((a, b) => a.gameDay.localeCompare(b.gameDay))
    .slice(-MAX_HISTORY_DAYS);
}

export function reconcileGameDay(state: AppState, now: Date): AppState {
  const { gameDay } = getGameDaySnapshot(now, {
    resetOffsetMinutes: state.settings.resetOffsetMinutes,
  });
  const nowMs = now.getTime();

  const needsChange = state.profiles.some(
    (profile) =>
      profile.dailyState.gameDay !== gameDay ||
      profile.tasks.some(
        (task) =>
          task.kind === 'limited' &&
          !task.archivedAt &&
          (Date.parse(task.deadlineAt) <= nowMs ||
            (Boolean(task.completedAt) &&
              task.completedGameDay !== undefined &&
              task.completedGameDay !== gameDay)),
      ),
  );
  if (!needsChange) {
    return state;
  }

  const nowIso = now.toISOString();
  // Passive Game Day rollover and automatic expiration are time-derived transitions,
  // NOT user mutations: preserve root state.updatedAt and entity updatedAt timestamps
  // so untouched devices do not trigger false Gist sync conflicts or clobber remote edits.
  return {
    ...state,
    profiles: state.profiles.map((profile) => {
      const priorGameDay = profile.dailyState.gameDay;
      const needsRollover = priorGameDay !== gameDay;
      const hasLimitedToArchive = profile.tasks.some(
        (task) =>
          task.kind === 'limited' &&
          !task.archivedAt &&
          (Date.parse(task.deadlineAt) <= nowMs ||
            (Boolean(task.completedAt) &&
              task.completedGameDay !== undefined &&
              task.completedGameDay !== gameDay)),
      );

      if (!needsRollover && !hasLimitedToArchive) {
        return profile;
      }

      // 1. Record prior Game Day snapshot into rolling 7-day history ONLY on forward rollover
      let nextHistory = profile.history;
      if (needsRollover && gameDay > priorGameDay) {
        const priorProgress = calculateDailyProgress(profile, {
          gameDay: priorGameDay,
          cycleAnchorWeekStart: state.settings.cycleAnchorWeekStart,
        });
        nextHistory = upsertHistoryEntry(profile.history, {
          gameDay: priorGameDay,
          completed: priorProgress.completed,
          total: priorProgress.total,
          percentage: priorProgress.percentage,
        });
      }

      // 2. Auto-archive expired or prior-day completed Limited-Time Event Tasks
      const nextTasks = hasLimitedToArchive
        ? profile.tasks.map((task) => {
            if (task.kind !== 'limited' || task.archivedAt) {
              return task;
            }
            const isExpired = Date.parse(task.deadlineAt) <= nowMs;
            const isPriorDayCompleted =
              Boolean(task.completedAt) &&
              task.completedGameDay !== undefined &&
              task.completedGameDay !== gameDay;
            if (task.completedAt && (isExpired || isPriorDayCompleted)) {
              return {
                ...task,
                archivedAt: nowIso,
                archiveReason: 'completed' as const,
              };
            }
            if (isExpired) {
              return {
                ...task,
                archivedAt: nowIso,
                archiveReason: 'expired' as const,
              };
            }
            return task;
          })
        : profile.tasks;

      return {
        ...profile,
        tasks: nextTasks,
        dailyState: needsRollover
          ? {
              gameDay,
              completedTaskIds: {},
              taskCounts: {},
            }
          : profile.dailyState,
        history: nextHistory,
      };
    }),
  };
}

function sanitizeTemplateTaskDefinition(
  raw: unknown,
  fallbackGameDay: GameDay,
): TemplateTaskDefinition | null {
  if (!isRecord(raw) || typeof raw.title !== 'string') {
    return null;
  }
  const trimmedTitle = raw.title.trim();
  if (!trimmedTitle) {
    return null;
  }
  const title = migrateLegacyPresetTitle(trimmedTitle);
  const notes =
    typeof raw.notes === 'string' && raw.notes.trim() ? raw.notes.trim() : undefined;
  const subtasks = normalizeTemplateSubtasks(raw.subtasks);

  if (raw.kind === 'limited') {
    if (!isValidIsoTimestamp(raw.deadlineAt)) {
      return null;
    }
    return {
      kind: 'limited',
      title,
      ...(notes ? { notes } : {}),
      category: sanitizeTaskCategory(raw.category),
      icon: sanitizeTaskIcon(raw.icon),
      completionMode: sanitizeCompletionMode(raw.completionMode),
      ...(subtasks ? { subtasks } : {}),
      deadlineAt: new Date(Date.parse(raw.deadlineAt)).toISOString(),
    };
  }

  return {
    kind: 'recurring',
    title,
    ...(notes ? { notes } : {}),
    category: sanitizeTaskCategory(raw.category),
    icon: sanitizeTaskIcon(raw.icon),
    completionMode: sanitizeCompletionMode(raw.completionMode),
    ...(subtasks ? { subtasks } : {}),
    recurrence: sanitizeRecurrenceRule(raw.recurrence, fallbackGameDay),
    ...(sanitizeTimeWindow(raw.timeWindow)
      ? { timeWindow: sanitizeTimeWindow(raw.timeWindow) }
      : {}),
    ...(sanitizeEffectiveRange(raw.effectiveRange)
      ? { effectiveRange: sanitizeEffectiveRange(raw.effectiveRange) }
      : {}),
    ...(typeof raw.paused === 'boolean' ? { paused: raw.paused } : {}),
  };
}

function sanitizeTaskPool(
  raw: unknown,
  fallbackGameDay: GameDay,
  fallbackIso: string,
): TaskPoolItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seenIds = new Set<string>();
  const result: TaskPoolItem[] = [];
  for (const entry of raw) {
    if (!isRecord(entry) || typeof entry.id !== 'string' || !entry.id.trim()) {
      continue;
    }
    if (seenIds.has(entry.id)) {
      continue;
    }
    const def = sanitizeTemplateTaskDefinition(entry, fallbackGameDay);
    if (!def) {
      continue;
    }
    seenIds.add(entry.id);
    result.push({
      ...def,
      id: entry.id,
      createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : fallbackIso,
      updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : fallbackIso,
    });
  }
  return result;
}

function sanitizeCustomTemplates(
  raw: unknown,
  fallbackGameDay: GameDay,
  fallbackIso: string,
): CustomTemplate[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seenIds = new Set<string>();
  const result: CustomTemplate[] = [];
  for (const entry of raw) {
    if (
      !isRecord(entry) ||
      typeof entry.id !== 'string' ||
      !entry.id.trim() ||
      typeof entry.name !== 'string'
    ) {
      continue;
    }
    const name = entry.name.trim();
    if (!name || seenIds.has(entry.id)) {
      continue;
    }
    const rawTasks = Array.isArray(entry.tasks) ? entry.tasks : [];
    const tasks = rawTasks
      .map((item) => sanitizeTemplateTaskDefinition(item, fallbackGameDay))
      .filter((item): item is TemplateTaskDefinition => item !== null);
    if (tasks.length === 0) {
      continue;
    }
    const description =
      typeof entry.description === 'string' && entry.description.trim()
        ? entry.description.trim()
        : undefined;
    seenIds.add(entry.id);
    result.push({
      id: entry.id,
      name,
      ...(description ? { description } : {}),
      tasks,
      createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : fallbackIso,
      updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : fallbackIso,
    });
  }
  return result;
}

export function sanitizeAppState(
  raw: unknown,
  now: Date,
  options: { reconcile?: boolean } = {},
): AppState | null {
  if (!isRecord(raw)) {
    return null;
  }

  const nowIso = now.toISOString();
  const rawSettings = isRecord(raw.settings) ? raw.settings : {};
  const resetOffsetMinutes = clampResetOffsetMinutes(
    typeof rawSettings.resetOffsetMinutes === 'number'
      ? rawSettings.resetOffsetMinutes
      : 0,
  );
  const theme = normalizeTheme(rawSettings.theme);
  const cycleAnchorWeekStart = sanitizeCycleAnchorWeekStart(
    rawSettings.cycleAnchorWeekStart,
  );
  const biWeeklyCalibration = sanitizeBiWeeklyCalibration(
    rawSettings.biWeeklyCalibration,
    nowIso,
  );
  const { gameDay } = getGameDaySnapshot(now, { resetOffsetMinutes });

  const rawProfiles = Array.isArray(raw.profiles) ? raw.profiles : [];
  const profiles = rawProfiles
    .map((profile) => sanitizeProfile(profile, gameDay, nowIso))
    .filter((profile): profile is Profile => profile !== null);

  if (profiles.length === 0) {
    return null;
  }

  const activeProfileId =
    typeof raw.activeProfileId === 'string' &&
    profiles.some((profile) => profile.id === raw.activeProfileId)
      ? raw.activeProfileId
      : profiles[0].id;

  const lastServerSyncAt =
    typeof raw.lastServerSyncAt === 'string' &&
    !Number.isNaN(new Date(raw.lastServerSyncAt).getTime())
      ? raw.lastServerSyncAt
      : undefined;

  const tombstones = sanitizeSyncTombstones(raw.tombstones);

  const hydrated: AppState = {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : nowIso,
    activeProfileId,
    settings: {
      theme,
      resetOffsetMinutes,
      cycleAnchorWeekStart,
      ...(biWeeklyCalibration ? { biWeeklyCalibration } : {}),
    },
    profiles,
    taskPool: sanitizeTaskPool(raw.taskPool, gameDay, nowIso),
    customTemplates: sanitizeCustomTemplates(raw.customTemplates, gameDay, nowIso),
    scopedServers: sanitizeScopedServers(raw.scopedServers, nowIso),
    ...(lastServerSyncAt ? { lastServerSyncAt } : {}),
    ...(tombstones ? { tombstones } : {}),
  };

  return options.reconcile === false ? hydrated : reconcileGameDay(hydrated, now);
}

export function loadState(storage: StorageAdapter, now: Date): AppState {
  const rawJson = storage.getItem(STORAGE_KEY);
  if (!rawJson) {
    return createInitialState(now);
  }

  try {
    const parsed: unknown = JSON.parse(rawJson);
    return sanitizeAppState(parsed, now, { reconcile: true }) ?? createInitialState(now);
  } catch {
    return createInitialState(now);
  }
}

export function saveState(storage: StorageAdapter, state: AppState): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function getActiveProfile(state: AppState): Profile {
  return (
    state.profiles.find((profile) => profile.id === state.activeProfileId) ??
    state.profiles[0]
  );
}

export function getSubtaskCounterValue(
  subtask: Pick<RecurringSubtask, 'id' | 'completionMode'> & {
    counterValue?: number;
  },
  dailyState: DailyState,
): number {
  if (subtask.completionMode.type !== 'counter') {
    return 0;
  }
  const value =
    typeof subtask.counterValue === 'number'
      ? subtask.counterValue
      : (dailyState.taskCounts[subtask.id] ?? 0);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

export function isSubtaskCompleted(
  subtask: Pick<RecurringSubtask, 'id' | 'completionMode'> & {
    completed?: boolean;
    counterValue?: number;
  },
  dailyState: DailyState,
): boolean {
  if (subtask.completionMode.type === 'counter') {
    return getSubtaskCounterValue(subtask, dailyState) >= subtask.completionMode.targetCount;
  }
  if (typeof subtask.completed === 'boolean') {
    return subtask.completed;
  }
  return dailyState.completedTaskIds[subtask.id] === true;
}

export function getTaskSubtaskProgress(
  task: Pick<ProfileTask, 'kind'> & {
    subtasks?: readonly (RecurringSubtask | LimitedTimeSubtask)[];
  },
  dailyState: DailyState,
): { completed: number; total: number } | null {
  if (!task.subtasks || task.subtasks.length === 0) {
    return null;
  }
  let completed = 0;
  for (const sub of task.subtasks) {
    if (isSubtaskCompleted(sub, dailyState)) {
      completed += 1;
    }
  }
  return { completed, total: task.subtasks.length };
}

export function getTaskCounterValue(
  task: Pick<ProfileTask, 'id' | 'kind' | 'completionMode'> & {
    counterValue?: number;
  },
  dailyState: DailyState,
): number {
  if (task.completionMode.type !== 'counter') {
    return 0;
  }
  if (task.kind === 'limited') {
    const value = task.counterValue ?? 0;
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  }
  const value = dailyState.taskCounts[task.id] ?? 0;
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

export function isTaskCompleted(
  task: Pick<ProfileTask, 'id' | 'kind' | 'completionMode'> & {
    counterValue?: number;
    completedAt?: string;
    subtasks?: readonly (RecurringSubtask | LimitedTimeSubtask)[];
  },
  dailyState: DailyState,
): boolean {
  if (task.subtasks && task.subtasks.length > 0) {
    return task.subtasks.every((sub) => isSubtaskCompleted(sub, dailyState));
  }
  if (task.kind === 'limited') {
    if (task.completedAt) {
      return true;
    }
    if (task.completionMode.type === 'counter') {
      return getTaskCounterValue(task, dailyState) >= task.completionMode.targetCount;
    }
    return false;
  }
  if (task.completionMode.type === 'counter') {
    return getTaskCounterValue(task, dailyState) >= task.completionMode.targetCount;
  }
  return dailyState.completedTaskIds[task.id] === true;
}

export function getAbsorbableFlatTasks(
  profile: Profile,
  parentTaskId: string,
  kind: 'recurring',
): RecurringTask[];
export function getAbsorbableFlatTasks(
  profile: Profile,
  parentTaskId: string,
  kind: 'limited',
): LimitedTimeTask[];
export function getAbsorbableFlatTasks(
  profile: Profile,
  parentTaskId: string,
  kind: 'recurring' | 'limited',
): ProfileTask[];
export function getAbsorbableFlatTasks(
  profile: Profile,
  parentTaskId: string,
  kind: 'recurring' | 'limited',
): ProfileTask[] {
  return profile.tasks.filter((task) => {
    if (task.id === parentTaskId || task.kind !== kind) {
      return false;
    }
    if (task.kind === 'limited' && task.archivedAt) {
      return false;
    }
    if (task.subtasks && task.subtasks.length > 0) {
      return false;
    }
    return true;
  });
}

function mergeSubtasksWithAbsorbedDrafts(
  hasDraftSubtasks: boolean,
  draftSubtasks: readonly SubtaskDraft[] | undefined,
  existingSubtasks: readonly RecurringSubtask[] | undefined,
  absorbedDrafts: readonly SubtaskDraft[],
): (RecurringSubtask | SubtaskDraft)[] | undefined;
function mergeSubtasksWithAbsorbedDrafts(
  hasDraftSubtasks: boolean,
  draftSubtasks: readonly SubtaskDraft[] | undefined,
  existingSubtasks: readonly LimitedTimeSubtask[] | undefined,
  absorbedDrafts: readonly SubtaskDraft[],
): (LimitedTimeSubtask | SubtaskDraft)[] | undefined;
function mergeSubtasksWithAbsorbedDrafts<TSub extends RecurringSubtask | LimitedTimeSubtask>(
  hasDraftSubtasks: boolean,
  draftSubtasks: readonly SubtaskDraft[] | undefined,
  existingSubtasks: readonly TSub[] | undefined,
  absorbedDrafts: readonly SubtaskDraft[],
): (TSub | SubtaskDraft)[] | undefined;
function mergeSubtasksWithAbsorbedDrafts<TSub extends RecurringSubtask | LimitedTimeSubtask>(
  hasDraftSubtasks: boolean,
  draftSubtasks: readonly SubtaskDraft[] | undefined,
  existingSubtasks: readonly TSub[] | undefined,
  absorbedDrafts: readonly SubtaskDraft[],
): (TSub | SubtaskDraft)[] | undefined {
  if (hasDraftSubtasks) {
    return [...(draftSubtasks ?? []), ...absorbedDrafts];
  }
  if (absorbedDrafts.length > 0) {
    return [...(existingSubtasks ?? []), ...absorbedDrafts];
  }
  return undefined;
}

function resolveAbsorbedSubtaskDrafts(
  profile: Profile,
  parentTaskId: string,
  kind: 'recurring' | 'limited',
  absorbTaskIds: readonly string[] | undefined,
): { absorbedIds: Set<string>; absorbedDrafts: SubtaskDraft[] } {
  const absorbedIds = new Set<string>();
  const absorbedDrafts: SubtaskDraft[] = [];
  if (!absorbTaskIds || absorbTaskIds.length === 0) {
    return { absorbedIds, absorbedDrafts };
  }

  const eligible = getAbsorbableFlatTasks(profile, parentTaskId, kind);
  const eligibleById = new Map(eligible.map((task) => [task.id, task]));

  for (const candidateId of absorbTaskIds) {
    if (absorbedIds.has(candidateId)) {
      continue;
    }
    const target = eligibleById.get(candidateId);
    if (!target) {
      continue;
    }
    absorbedIds.add(target.id);
    const seedProgress =
      target.kind === 'limited'
        ? {
            completed: Boolean(target.completedAt),
            counterValue: target.counterValue,
          }
        : target.completionMode.type === 'counter'
          ? {
              completed: isTaskCompleted(target, profile.dailyState),
              counterValue: getTaskCounterValue(target, profile.dailyState),
            }
          : {
              completed: isTaskCompleted(target, profile.dailyState),
            };
    absorbedDrafts.push({
      title: target.title,
      ...(target.notes ? { notes: target.notes } : {}),
      completionMode:
        target.completionMode.type === 'counter'
          ? { type: 'counter', targetCount: target.completionMode.targetCount }
          : { type: 'checkbox' },
      seedProgress,
    });
  }

  return { absorbedIds, absorbedDrafts };
}

function prepareSubtaskAbsorptionForUpdate<TSub extends RecurringSubtask | LimitedTimeSubtask>(
  profile: Profile,
  parentTaskId: string,
  kind: 'recurring' | 'limited',
  hasDraftSubtasks: boolean,
  draftSubtasks: readonly SubtaskDraft[] | undefined,
  existingSubtasks: readonly TSub[] | undefined,
  absorbTaskIds: readonly string[] | undefined,
  absorbedTombstoneKeys: string[],
): {
  absorbedIds: Set<string>;
  rawSubtaskDrafts: (TSub | SubtaskDraft)[] | undefined;
} {
  const { absorbedIds, absorbedDrafts } = resolveAbsorbedSubtaskDrafts(
    profile,
    parentTaskId,
    kind,
    absorbTaskIds,
  );
  for (const absorbedId of absorbedIds) {
    absorbedTombstoneKeys.push(`${profile.id}:${absorbedId}`);
  }
  const rawSubtaskDrafts = mergeSubtasksWithAbsorbedDrafts(
    hasDraftSubtasks,
    draftSubtasks,
    existingSubtasks,
    absorbedDrafts,
  );
  return { absorbedIds, rawSubtaskDrafts };
}

export function createProfile(
  state: AppState,
  draft: ProfileDraft,
  now: Date,
  options: { activate?: boolean } = {},
): AppState {
  const normalized = normalizeProfileDraft(draft);
  if (!normalized) {
    return state;
  }

  const reconciled = reconcileGameDay(state, now);
  const nowIso = now.toISOString();
  const { gameDay } = getGameDaySnapshot(now, {
    resetOffsetMinutes: reconciled.settings.resetOffsetMinutes,
  });

  const newProfile: Profile = {
    id: createId('profile'),
    name: normalized.name,
    homeServerId: normalized.homeServerId,
    watchedServers: [],
    avatar: normalized.avatar,
    preferences: createDefaultPreferences(),
    tasks: [],
    goals: [],
    dailyState: {
      gameDay,
      completedTaskIds: {},
      taskCounts: {},
    },
    history: [],
    updatedAt: nowIso,
  };

  const shouldActivate = options.activate ?? true;

  return {
    ...reconciled,
    updatedAt: nowIso,
    activeProfileId: shouldActivate ? newProfile.id : reconciled.activeProfileId,
    profiles: [...reconciled.profiles, newProfile],
  };
}

export function updateProfile(
  state: AppState,
  profileId: string,
  draft: ProfileDraft,
  now: Date,
): AppState {
  const normalized = normalizeProfileDraft(draft);
  if (!normalized) {
    return state;
  }

  const reconciled = reconcileGameDay(state, now);
  if (!reconciled.profiles.some((profile) => profile.id === profileId)) {
    return reconciled;
  }

  const nowIso = now.toISOString();

  return {
    ...reconciled,
    updatedAt: nowIso,
    profiles: reconciled.profiles.map((profile) =>
      profile.id === profileId
        ? {
            ...profile,
            name: normalized.name,
            homeServerId: normalized.homeServerId,
            avatar: normalized.avatar,
            updatedAt: nowIso,
          }
        : profile,
    ),
  };
}

export function switchActiveProfile(
  state: AppState,
  profileId: string,
  now: Date,
): AppState {
  const reconciled = reconcileGameDay(state, now);
  if (
    reconciled.activeProfileId === profileId ||
    !reconciled.profiles.some((profile) => profile.id === profileId)
  ) {
    return reconciled;
  }

  return {
    ...reconciled,
    activeProfileId: profileId,
    updatedAt: now.toISOString(),
  };
}

export function deleteProfile(
  state: AppState,
  profileId: string,
  now: Date,
): AppState {
  const reconciled = reconcileGameDay(state, now);
  if (reconciled.profiles.length <= 1) {
    return reconciled;
  }

  const targetIndex = reconciled.profiles.findIndex(
    (profile) => profile.id === profileId,
  );
  if (targetIndex === -1) {
    return reconciled;
  }

  const remainingProfiles = reconciled.profiles.filter(
    (profile) => profile.id !== profileId,
  );

  const nextActiveId =
    reconciled.activeProfileId === profileId
      ? remainingProfiles[Math.min(targetIndex, remainingProfiles.length - 1)].id
      : reconciled.activeProfileId;

  const nowIso = now.toISOString();
  const nextTombstones = recordTombstones(
    reconciled.tombstones,
    'profiles',
    [profileId],
    nowIso,
  );

  return withUpdatedTombstones(
    {
      ...reconciled,
      activeProfileId: nextActiveId,
      profiles: remainingProfiles,
      updatedAt: nowIso,
    },
    nextTombstones,
  );
}

function updateActiveProfile(
  state: AppState,
  now: Date,
  updater: (profile: Profile) => Profile,
): AppState {
  const reconciled = reconcileGameDay(state, now);
  const nowIso = now.toISOString();
  const activeId = getActiveProfile(reconciled).id;

  return {
    ...reconciled,
    updatedAt: nowIso,
    profiles: reconciled.profiles.map((profile) =>
      profile.id === activeId ? updater(profile) : profile,
    ),
  };
}

export function updateProfilePreferences(
  state: AppState,
  patch: Partial<ProfilePreferences>,
  now: Date,
): AppState {
  const nowIso = now.toISOString();

  return updateActiveProfile(state, now, (profile) => ({
    ...profile,
    preferences: {
      autoSinkCompleted:
        patch.autoSinkCompleted !== undefined
          ? Boolean(patch.autoSinkCompleted)
          : profile.preferences.autoSinkCompleted,
      collapsedPanels:
        patch.collapsedPanels !== undefined
          ? { ...profile.preferences.collapsedPanels, ...patch.collapsedPanels }
          : profile.preferences.collapsedPanels,
    },
    updatedAt: nowIso,
  }));
}

function cloneTemplateTaskDefinition(
  def: TemplateTaskDefinition,
): TemplateTaskDefinition {
  const subtasks = cloneTemplateSubtasks(def.subtasks);
  if (def.kind === 'limited') {
    return {
      kind: 'limited',
      title: def.title,
      ...(def.notes ? { notes: def.notes } : {}),
      category: def.category,
      icon: { ...def.icon },
      completionMode:
        def.completionMode.type === 'counter'
          ? { type: 'counter', targetCount: def.completionMode.targetCount }
          : { type: 'checkbox' },
      ...(subtasks ? { subtasks } : {}),
      deadlineAt: def.deadlineAt,
    };
  }
  return {
    kind: 'recurring',
    title: def.title,
    ...(def.notes ? { notes: def.notes } : {}),
    category: def.category,
    icon: { ...def.icon },
    completionMode:
      def.completionMode.type === 'counter'
        ? { type: 'counter', targetCount: def.completionMode.targetCount }
        : { type: 'checkbox' },
    ...(subtasks ? { subtasks } : {}),
    recurrence: cloneRecurrenceRule(def.recurrence),
    ...(def.timeWindow ? { timeWindow: { ...def.timeWindow } } : {}),
    ...(def.effectiveRange ? { effectiveRange: { ...def.effectiveRange } } : {}),
    ...(def.paused !== undefined ? { paused: def.paused } : {}),
  };
}

export function profileTaskToTemplateDefinition(
  task: ProfileTask,
): TemplateTaskDefinition {
  const subtasks = cloneTemplateSubtasks(task.subtasks);
  if (task.kind === 'limited') {
    return cloneTemplateTaskDefinition({
      kind: 'limited',
      title: task.title,
      ...(task.notes ? { notes: task.notes } : {}),
      category: task.category,
      icon: task.icon,
      completionMode: task.completionMode,
      ...(subtasks ? { subtasks } : {}),
      deadlineAt: task.deadlineAt,
    });
  }
  return cloneTemplateTaskDefinition({
    kind: 'recurring',
    title: task.title,
    ...(task.notes ? { notes: task.notes } : {}),
    category: task.category,
    icon: task.icon,
    completionMode: task.completionMode,
    ...(subtasks ? { subtasks } : {}),
    recurrence: task.recurrence,
    ...(task.timeWindow ? { timeWindow: task.timeWindow } : {}),
    ...(task.effectiveRange ? { effectiveRange: task.effectiveRange } : {}),
    paused: task.paused,
  });
}

export function getTaskPoolSignature(
  item: Pick<TemplateTaskDefinition, 'kind' | 'title'>,
): string {
  return `${item.kind}::${item.title.trim().toLowerCase()}`;
}

function upsertTaskPoolDefinition(
  pool: readonly TaskPoolItem[],
  definition: TemplateTaskDefinition,
  nowIso: string,
): TaskPoolItem[] {
  const cloned = cloneTemplateTaskDefinition(definition);
  const sig = getTaskPoolSignature(cloned);
  const existingIndex = pool.findIndex(
    (item) => getTaskPoolSignature(item) === sig,
  );

  if (existingIndex >= 0) {
    const existing = pool[existingIndex];
    const updated: TaskPoolItem = {
      ...cloned,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: nowIso,
    };
    return pool.map((item, idx) => (idx === existingIndex ? updated : item));
  }

  const created: TaskPoolItem = {
    ...cloned,
    id: createId('pool'),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  return [...pool, created];
}

function captureTaskToPoolIfEnabled(
  state: AppState,
  capturedTask: ProfileTask | null,
  captureToTaskPool: boolean | undefined,
  nowIso: string,
): AppState {
  if (captureToTaskPool === false || !capturedTask) {
    return state;
  }

  const nextTaskPool = upsertTaskPoolDefinition(
    state.taskPool,
    profileTaskToTemplateDefinition(capturedTask),
    nowIso,
  );
  const upsertedPoolItem = nextTaskPool.find(
    (item) => getTaskPoolSignature(item) === getTaskPoolSignature(capturedTask),
  );
  const nextTombstones = upsertedPoolItem
    ? clearTombstones(state.tombstones, 'taskPool', [upsertedPoolItem.id])
    : state.tombstones;

  return withUpdatedTombstones(
    {
      ...state,
      taskPool: nextTaskPool,
    },
    nextTombstones,
  );
}

function finalizeTaskUpdate(
  nextState: AppState,
  updatedTask: ProfileTask | null,
  absorbedTombstoneKeys: readonly string[],
  captureToTaskPool: boolean | undefined,
  nowIso: string,
): AppState {
  const stateWithTombstones =
    absorbedTombstoneKeys.length === 0
      ? nextState
      : withUpdatedTombstones(
          nextState,
          recordTombstones(nextState.tombstones, 'tasks', absorbedTombstoneKeys, nowIso),
        );

  return captureToTaskPool === true
    ? captureTaskToPoolIfEnabled(stateWithTombstones, updatedTask, true, nowIso)
    : stateWithTombstones;
}

export function addRecurringTask(
  state: AppState,
  draft: RecurringTaskDraft,
  now: Date,
): AppState {
  const title = draft.title.trim();
  if (!title) {
    return state;
  }
  const nowIso = now.toISOString();
  let capturedTask: RecurringTask | null = null;

  const nextState = updateActiveProfile(state, now, (profile) => {
    const subtasks = normalizeRecurringSubtasks(draft.subtasks);
    const newTask: RecurringTask = {
      id: createId('task'),
      kind: 'recurring',
      title,
      notes: draft.notes?.trim() ? draft.notes.trim() : undefined,
      category: draft.category
        ? sanitizeTaskCategory(draft.category)
        : DEFAULT_TASK_CATEGORY,
      icon: draft.icon ? sanitizeTaskIcon(draft.icon) : createDefaultTaskIcon(),
      completionMode: draft.completionMode
        ? sanitizeCompletionMode(draft.completionMode)
        : { type: 'checkbox' },
      ...(subtasks ? { subtasks } : {}),
      recurrence: draft.recurrence
        ? sanitizeRecurrenceRule(draft.recurrence, profile.dailyState.gameDay)
        : { type: 'daily' },
      timeWindow: sanitizeTimeWindow(draft.timeWindow),
      effectiveRange: sanitizeEffectiveRange(draft.effectiveRange),
      paused: Boolean(draft.paused),
      order: profile.tasks.length,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    capturedTask = newTask;

    return {
      ...profile,
      tasks: [...profile.tasks, newTask],
      updatedAt: nowIso,
    };
  });

  return captureTaskToPoolIfEnabled(
    nextState,
    capturedTask,
    draft.captureToTaskPool,
    nowIso,
  );
}

export function updateRecurringTask(
  state: AppState,
  taskId: string,
  draft: RecurringTaskDraft,
  now: Date,
): AppState {
  const title = draft.title.trim();
  if (!title) {
    return state;
  }
  const nowIso = now.toISOString();
  const absorbedTombstoneKeys: string[] = [];
  let updatedTaskRef: RecurringTask | null = null;

  const nextState = updateActiveProfile(state, now, (profile) => {
    const existing = profile.tasks.find((task) => task.id === taskId);
    if (!existing || existing.kind !== 'recurring') {
      return profile;
    }

    const nextCompletionMode =
      draft.completionMode !== undefined
        ? sanitizeCompletionMode(draft.completionMode)
        : existing.completionMode;

    const { absorbedIds, rawSubtaskDrafts } = prepareSubtaskAbsorptionForUpdate(
      profile,
      taskId,
      'recurring',
      'subtasks' in draft,
      draft.subtasks,
      existing.subtasks,
      draft.absorbTaskIds,
      absorbedTombstoneKeys,
    );

    const nextCompletedTaskIds = { ...profile.dailyState.completedTaskIds };
    const nextTaskCounts = { ...profile.dailyState.taskCounts };

    const nextSubtasks =
      rawSubtaskDrafts !== undefined
        ? materializeRecurringSubtasks(
            rawSubtaskDrafts,
            existing.subtasks,
            nextCompletedTaskIds,
            nextTaskCounts,
          )
        : existing.subtasks;

    if (existing.completionMode.type !== nextCompletionMode.type) {
      delete nextCompletedTaskIds[taskId];
      delete nextTaskCounts[taskId];
    }

    if (nextSubtasks && nextSubtasks.length > 0) {
      delete nextCompletedTaskIds[taskId];
      delete nextTaskCounts[taskId];
    }

    const nextSubtaskById = new Map((nextSubtasks ?? []).map((sub) => [sub.id, sub]));
    for (const prevSub of existing.subtasks ?? []) {
      const surviving = nextSubtaskById.get(prevSub.id);
      if (!surviving || surviving.completionMode.type !== prevSub.completionMode.type) {
        delete nextCompletedTaskIds[prevSub.id];
        delete nextTaskCounts[prevSub.id];
      }
    }

    for (const absorbedId of absorbedIds) {
      delete nextCompletedTaskIds[absorbedId];
      delete nextTaskCounts[absorbedId];
    }

    const { subtasks: _prevSubtasks, ...restExisting } = existing;
    const updatedTask: RecurringTask = {
      ...restExisting,
      title,
      notes:
        'notes' in draft
          ? draft.notes?.trim()
            ? draft.notes.trim()
            : undefined
          : existing.notes,
      category:
        draft.category !== undefined
          ? sanitizeTaskCategory(draft.category)
          : existing.category,
      icon:
        draft.icon !== undefined ? sanitizeTaskIcon(draft.icon) : existing.icon,
      completionMode: nextCompletionMode,
      ...(nextSubtasks ? { subtasks: nextSubtasks } : {}),
      recurrence:
        draft.recurrence !== undefined
          ? sanitizeRecurrenceRule(draft.recurrence, profile.dailyState.gameDay)
          : existing.recurrence,
      timeWindow:
        'timeWindow' in draft
          ? sanitizeTimeWindow(draft.timeWindow)
          : existing.timeWindow,
      effectiveRange:
        'effectiveRange' in draft
          ? sanitizeEffectiveRange(draft.effectiveRange)
          : existing.effectiveRange,
      paused: draft.paused !== undefined ? Boolean(draft.paused) : existing.paused,
      updatedAt: nowIso,
    };
    updatedTaskRef = updatedTask;

    return {
      ...profile,
      tasks: profile.tasks
        .filter((task) => !absorbedIds.has(task.id))
        .map((task) => (task.id === taskId ? updatedTask : task)),
      dailyState: {
        ...profile.dailyState,
        completedTaskIds: nextCompletedTaskIds,
        taskCounts: nextTaskCounts,
      },
      updatedAt: nowIso,
    };
  });

  return finalizeTaskUpdate(
    nextState,
    updatedTaskRef,
    absorbedTombstoneKeys,
    draft.captureToTaskPool,
    nowIso,
  );
}

export function addLimitedTimeTask(
  state: AppState,
  draft: LimitedTimeTaskDraft,
  now: Date,
): AppState {
  const title = draft.title.trim();
  if (!title || !isValidIsoTimestamp(draft.deadlineAt)) {
    return state;
  }
  const nowIso = now.toISOString();
  const normalizedDeadline = new Date(Date.parse(draft.deadlineAt)).toISOString();
  const isExpired = Date.parse(normalizedDeadline) <= now.getTime();
  let capturedTask: LimitedTimeTask | null = null;

  const nextState = updateActiveProfile(state, now, (profile) => {
    const subtasks = normalizeLimitedTimeSubtasks(draft.subtasks);
    const allSubtasksCompleted = subtasks ? subtasks.every((sub) => sub.completed) : false;

    const newTask: LimitedTimeTask = {
      id: createId('task'),
      kind: 'limited',
      title,
      notes: draft.notes?.trim() ? draft.notes.trim() : undefined,
      category: draft.category ? sanitizeTaskCategory(draft.category) : 'event',
      icon: draft.icon
        ? sanitizeTaskIcon(draft.icon)
        : createDefaultTaskIcon('shiny-star'),
      completionMode: draft.completionMode
        ? sanitizeCompletionMode(draft.completionMode)
        : { type: 'checkbox' },
      ...(subtasks ? { subtasks } : {}),
      deadlineAt: normalizedDeadline,
      counterValue: 0,
      ...(allSubtasksCompleted
        ? {
            completedAt: nowIso,
            completedGameDay: profile.dailyState.gameDay,
          }
        : {}),
      ...(isExpired
        ? {
            archivedAt: nowIso,
            archiveReason: (allSubtasksCompleted ? 'completed' : 'expired') as LimitedTaskArchiveReason,
          }
        : {}),
      order: profile.tasks.length,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    capturedTask = newTask;

    return {
      ...profile,
      tasks: [...profile.tasks, newTask],
      updatedAt: nowIso,
    };
  });

  return captureTaskToPoolIfEnabled(
    nextState,
    capturedTask,
    draft.captureToTaskPool,
    nowIso,
  );
}

export function updateLimitedTimeTask(
  state: AppState,
  taskId: string,
  draft: LimitedTimeTaskDraft,
  now: Date,
): AppState {
  const title = draft.title.trim();
  if (!title || !isValidIsoTimestamp(draft.deadlineAt)) {
    return state;
  }
  const nowIso = now.toISOString();
  const normalizedDeadline = new Date(Date.parse(draft.deadlineAt)).toISOString();
  const isExpired = Date.parse(normalizedDeadline) <= now.getTime();
  const absorbedTombstoneKeys: string[] = [];
  let updatedTaskRef: LimitedTimeTask | null = null;

  const nextState = updateActiveProfile(state, now, (profile) => {
    const existing = profile.tasks.find((task) => task.id === taskId);
    if (!existing || existing.kind !== 'limited') {
      return profile;
    }

    const { absorbedIds, rawSubtaskDrafts } = prepareSubtaskAbsorptionForUpdate(
      profile,
      taskId,
      'limited',
      'subtasks' in draft,
      draft.subtasks,
      existing.subtasks,
      draft.absorbTaskIds,
      absorbedTombstoneKeys,
    );

    const nextSubtasks =
      rawSubtaskDrafts !== undefined
        ? normalizeLimitedTimeSubtasks(rawSubtaskDrafts, existing.subtasks)
        : existing.subtasks;

    const nextCompletionMode =
      draft.completionMode !== undefined
        ? sanitizeCompletionMode(draft.completionMode)
        : existing.completionMode;

    let nextCounterValue = existing.counterValue;
    if (nextSubtasks && nextSubtasks.length > 0) {
      nextCounterValue = 0;
    } else if (existing.subtasks && existing.subtasks.length > 0) {
      // Reverting from subtask bundle back to flat limited task starts counter at 0
      nextCounterValue = 0;
    } else if (existing.completionMode.type !== nextCompletionMode.type) {
      nextCounterValue = 0;
    } else if (nextCompletionMode.type === 'counter') {
      nextCounterValue = Math.min(nextCounterValue, nextCompletionMode.targetCount);
    }

    let archivedAt = existing.archivedAt;
    let archiveReason = existing.archiveReason;
    let completedAt = existing.completedAt;
    let completedGameDay = existing.completedGameDay;

    if (nextSubtasks && nextSubtasks.length > 0) {
      const allCompleted = nextSubtasks.every((sub) => sub.completed);
      if (!archivedAt) {
        if (allCompleted) {
          completedAt = existing.completedAt ?? nowIso;
          completedGameDay = existing.completedGameDay ?? profile.dailyState.gameDay;
          if (isExpired) {
            archivedAt = nowIso;
            archiveReason = 'completed';
          }
        } else {
          completedAt = undefined;
          completedGameDay = undefined;
          if (isExpired) {
            archivedAt = nowIso;
            archiveReason = 'expired';
          }
        }
      }
    } else {
      if (existing.subtasks && existing.subtasks.length > 0) {
        completedAt = undefined;
        completedGameDay = undefined;
      }
      // If edited task reached counter target after lowering targetCount, auto-archive as completed
      if (
        !archivedAt &&
        nextCompletionMode.type === 'counter' &&
        nextCounterValue >= nextCompletionMode.targetCount
      ) {
        completedAt = nowIso;
        completedGameDay = profile.dailyState.gameDay;
        archivedAt = nowIso;
        archiveReason = 'completed';
      } else if (!archivedAt && isExpired) {
        archivedAt = nowIso;
        archiveReason = 'expired';
      }
    }

    const { subtasks: _prevSubtasks, ...restExisting } = existing;
    const updatedTask: LimitedTimeTask = {
      ...restExisting,
      title,
      notes:
        'notes' in draft
          ? draft.notes?.trim()
            ? draft.notes.trim()
            : undefined
          : existing.notes,
      category:
        draft.category !== undefined
          ? sanitizeTaskCategory(draft.category)
          : existing.category,
      icon:
        draft.icon !== undefined ? sanitizeTaskIcon(draft.icon) : existing.icon,
      completionMode: nextCompletionMode,
      ...(nextSubtasks ? { subtasks: nextSubtasks } : {}),
      deadlineAt: normalizedDeadline,
      counterValue: nextCounterValue,
      completedAt,
      completedGameDay,
      archivedAt,
      archiveReason,
      updatedAt: nowIso,
    };
    updatedTaskRef = updatedTask;

    return {
      ...profile,
      tasks: profile.tasks
        .filter((task) => !absorbedIds.has(task.id))
        .map((task) => (task.id === taskId ? updatedTask : task)),
      updatedAt: nowIso,
    };
  });

  return finalizeTaskUpdate(
    nextState,
    updatedTaskRef,
    absorbedTombstoneKeys,
    draft.captureToTaskPool,
    nowIso,
  );
}

export function deleteTask(
  state: AppState,
  taskId: string,
  now: Date,
): AppState {
  const nowIso = now.toISOString();
  let deletedKey: string | null = null;

  const nextState = updateActiveProfile(state, now, (profile) => {
    const target = profile.tasks.find((task) => task.id === taskId);
    if (!target) {
      return profile;
    }
    deletedKey = `${profile.id}:${taskId}`;
    const nextCompleted = { ...profile.dailyState.completedTaskIds };
    delete nextCompleted[taskId];
    const nextCounts = { ...profile.dailyState.taskCounts };
    delete nextCounts[taskId];
    if (target.kind === 'recurring' && target.subtasks) {
      for (const sub of target.subtasks) {
        delete nextCompleted[sub.id];
        delete nextCounts[sub.id];
      }
    }

    return {
      ...profile,
      tasks: profile.tasks.filter((task) => task.id !== taskId),
      dailyState: {
        ...profile.dailyState,
        completedTaskIds: nextCompleted,
        taskCounts: nextCounts,
      },
      updatedAt: nowIso,
    };
  });

  if (!deletedKey) {
    return nextState;
  }
  return withUpdatedTombstones(
    nextState,
    recordTombstones(nextState.tombstones, 'tasks', [deletedKey], nowIso),
  );
}

export function deleteRecurringTask(
  state: AppState,
  taskId: string,
  now: Date,
): AppState {
  return deleteTask(state, taskId, now);
}

export function restoreLimitedTimeTask(
  state: AppState,
  taskId: string,
  now: Date,
): AppState {
  const nowIso = now.toISOString();
  const nowMs = now.getTime();

  return updateActiveProfile(state, now, (profile) => {
    const target = profile.tasks.find((task) => task.id === taskId);
    if (
      !target ||
      target.kind !== 'limited' ||
      (!target.archivedAt && !target.completedAt) ||
      Date.parse(target.deadlineAt) <= nowMs
    ) {
      return profile;
    }

    const restored: LimitedTimeTask = {
      ...target,
      ...(target.subtasks && target.subtasks.length > 0
        ? {
            subtasks: target.subtasks.map((sub) => ({
              ...sub,
              completed: false,
              counterValue: 0,
            })),
          }
        : {}),
      counterValue: 0,
      completedAt: undefined,
      completedGameDay: undefined,
      archivedAt: undefined,
      archiveReason: undefined,
      updatedAt: nowIso,
    };

    return {
      ...profile,
      tasks: profile.tasks.map((task) => (task.id === taskId ? restored : task)),
      updatedAt: nowIso,
    };
  });
}

export function purgeArchivedLimitedTask(
  state: AppState,
  taskId: string,
  now: Date,
): AppState {
  const nowIso = now.toISOString();
  let deletedKey: string | null = null;

  const nextState = updateActiveProfile(state, now, (profile) => {
    const target = profile.tasks.find((task) => task.id === taskId);
    if (!target || target.kind !== 'limited' || !target.archivedAt) {
      return profile;
    }
    deletedKey = `${profile.id}:${taskId}`;
    return {
      ...profile,
      tasks: profile.tasks.filter((task) => task.id !== taskId),
      updatedAt: nowIso,
    };
  });

  if (!deletedKey) {
    return nextState;
  }
  return withUpdatedTombstones(
    nextState,
    recordTombstones(nextState.tombstones, 'tasks', [deletedKey], nowIso),
  );
}

export function purgeAllArchivedLimitedTasks(
  state: AppState,
  now: Date,
): AppState {
  const nowIso = now.toISOString();
  const deletedKeys: string[] = [];

  const nextState = updateActiveProfile(state, now, (profile) => {
    const archived = profile.tasks.filter(
      (task) => task.kind === 'limited' && Boolean(task.archivedAt),
    );
    if (archived.length === 0) {
      return profile;
    }
    for (const task of archived) {
      deletedKeys.push(`${profile.id}:${task.id}`);
    }
    return {
      ...profile,
      tasks: profile.tasks.filter(
        (task) => !(task.kind === 'limited' && Boolean(task.archivedAt)),
      ),
      updatedAt: nowIso,
    };
  });

  if (deletedKeys.length === 0) {
    return nextState;
  }
  return withUpdatedTombstones(
    nextState,
    recordTombstones(nextState.tombstones, 'tasks', deletedKeys, nowIso),
  );
}

export function reorderProfileTask(
  state: AppState,
  sourceTaskId: string,
  targetTaskId: string,
  now: Date,
): AppState {
  if (sourceTaskId === targetTaskId) {
    return state;
  }
  const nowIso = now.toISOString();

  return updateActiveProfile(state, now, (profile) => {
    const sorted = profile.tasks.slice().sort((a, b) => a.order - b.order);
    const sourceIndex = sorted.findIndex((task) => task.id === sourceTaskId);
    const targetIndex = sorted.findIndex((task) => task.id === targetTaskId);
    if (sourceIndex === -1 || targetIndex === -1) {
      return profile;
    }
    if (sorted[sourceIndex].kind !== sorted[targetIndex].kind) {
      return profile;
    }

    const [moved] = sorted.splice(sourceIndex, 1);
    sorted.splice(targetIndex, 0, moved);

    const reindexed = sorted.map((task, index) =>
      task.order === index ? task : { ...task, order: index, updatedAt: nowIso },
    );

    return {
      ...profile,
      tasks: reindexed,
      updatedAt: nowIso,
    };
  });
}

export function toggleTaskPaused(
  state: AppState,
  taskId: string,
  now: Date,
): AppState {
  const nowIso = now.toISOString();

  return updateActiveProfile(state, now, (profile) => {
    const target = profile.tasks.find((task) => task.id === taskId);
    if (!target || target.kind !== 'recurring') {
      return profile;
    }

    return {
      ...profile,
      tasks: profile.tasks.map((task) =>
        task.id === taskId && task.kind === 'recurring'
          ? {
              ...task,
              paused: !task.paused,
              updatedAt: nowIso,
            }
          : task,
      ),
      updatedAt: nowIso,
    };
  });
}

export function toggleTaskCompletion(
  state: AppState,
  taskId: string,
  now: Date,
): AppState {
  const nowIso = now.toISOString();

  return updateActiveProfile(state, now, (profile) => {
    const task = profile.tasks.find((item) => item.id === taskId);
    if (!task) {
      return profile;
    }

    if (task.kind === 'limited') {
      if (task.subtasks && task.subtasks.length > 0) {
        const allCompleted = task.subtasks.every((sub) =>
          isSubtaskCompleted(sub, profile.dailyState),
        );
        if (allCompleted) {
          if (Date.parse(task.deadlineAt) <= now.getTime()) {
            return profile;
          }
          const restored: LimitedTimeTask = {
            ...task,
            subtasks: task.subtasks.map((sub) => ({
              ...sub,
              completed: false,
              counterValue: 0,
            })),
            counterValue: 0,
            completedAt: undefined,
            completedGameDay: undefined,
            archivedAt: undefined,
            archiveReason: undefined,
            updatedAt: nowIso,
          };
          return {
            ...profile,
            tasks: profile.tasks.map((item) => (item.id === taskId ? restored : item)),
            updatedAt: nowIso,
          };
        }

        const completedTask: LimitedTimeTask = {
          ...task,
          subtasks: task.subtasks.map((sub) =>
            sub.completionMode.type === 'counter'
              ? {
                  ...sub,
                  counterValue: sub.completionMode.targetCount,
                  completed: true,
                }
              : {
                  ...sub,
                  counterValue: 0,
                  completed: true,
                },
          ),
          completedAt: nowIso,
          completedGameDay: profile.dailyState.gameDay,
          archivedAt: undefined,
          archiveReason: undefined,
          updatedAt: nowIso,
        };
        return {
          ...profile,
          tasks: profile.tasks.map((item) => (item.id === taskId ? completedTask : item)),
          updatedAt: nowIso,
        };
      }

      const targetCount =
        task.completionMode.type === 'counter' ? task.completionMode.targetCount : 0;
      const alreadyCompleted = Boolean(task.completedAt);

      if (alreadyCompleted) {
        // Only uncomplete if unexpired
        if (Date.parse(task.deadlineAt) <= now.getTime()) {
          return profile;
        }
        const restored: LimitedTimeTask = {
          ...task,
          counterValue: 0,
          completedAt: undefined,
          completedGameDay: undefined,
          archivedAt: undefined,
          archiveReason: undefined,
          updatedAt: nowIso,
        };
        return {
          ...profile,
          tasks: profile.tasks.map((item) => (item.id === taskId ? restored : item)),
          updatedAt: nowIso,
        };
      }

      const completedTask: LimitedTimeTask = {
        ...task,
        counterValue:
          task.completionMode.type === 'counter' ? targetCount : task.counterValue,
        completedAt: nowIso,
        completedGameDay: profile.dailyState.gameDay,
        archivedAt: undefined,
        archiveReason: undefined,
        updatedAt: nowIso,
      };
      return {
        ...profile,
        tasks: profile.tasks.map((item) => (item.id === taskId ? completedTask : item)),
        updatedAt: nowIso,
      };
    }

    if (task.subtasks && task.subtasks.length > 0) {
      const allCompleted = task.subtasks.every((sub) =>
        isSubtaskCompleted(sub, profile.dailyState),
      );
      const nextCompleted = { ...profile.dailyState.completedTaskIds };
      const nextCounts = { ...profile.dailyState.taskCounts };
      delete nextCompleted[taskId];
      delete nextCounts[taskId];

      for (const sub of task.subtasks) {
        if (allCompleted) {
          delete nextCompleted[sub.id];
          delete nextCounts[sub.id];
        } else if (sub.completionMode.type === 'counter') {
          nextCounts[sub.id] = sub.completionMode.targetCount;
          delete nextCompleted[sub.id];
        } else {
          nextCompleted[sub.id] = true;
          delete nextCounts[sub.id];
        }
      }

      return {
        ...profile,
        dailyState: {
          ...profile.dailyState,
          completedTaskIds: nextCompleted,
          taskCounts: nextCounts,
        },
        updatedAt: nowIso,
      };
    }

    if (task.completionMode.type === 'counter') {
      const current = getTaskCounterValue(task, profile.dailyState);
      const nextCounts = { ...profile.dailyState.taskCounts };
      if (current >= task.completionMode.targetCount) {
        delete nextCounts[taskId];
      } else {
        nextCounts[taskId] = task.completionMode.targetCount;
      }

      return {
        ...profile,
        dailyState: {
          ...profile.dailyState,
          taskCounts: nextCounts,
        },
        updatedAt: nowIso,
      };
    }

    const nextCompleted = { ...profile.dailyState.completedTaskIds };
    if (nextCompleted[taskId]) {
      delete nextCompleted[taskId];
    } else {
      nextCompleted[taskId] = true;
    }

    return {
      ...profile,
      dailyState: {
        ...profile.dailyState,
        completedTaskIds: nextCompleted,
      },
      updatedAt: nowIso,
    };
  });
}

export function adjustCounterTask(
  state: AppState,
  taskId: string,
  delta: number,
  now: Date,
): AppState {
  const nowIso = now.toISOString();

  return updateActiveProfile(state, now, (profile) => {
    const task = profile.tasks.find((item) => item.id === taskId);
    if (!task || (task.subtasks && task.subtasks.length > 0) || task.completionMode.type !== 'counter') {
      return profile;
    }

    const current = getTaskCounterValue(task, profile.dailyState);
    const target = task.completionMode.targetCount;
    const nextValue = clampCounterDelta(current, target, delta);

    if (task.kind === 'limited') {
      const reachedTarget = nextValue >= target;
      const updatedLimited: LimitedTimeTask = {
        ...task,
        counterValue: nextValue,
        completedAt: reachedTarget ? task.completedAt ?? nowIso : undefined,
        completedGameDay: reachedTarget
          ? task.completedGameDay ?? profile.dailyState.gameDay
          : undefined,
        archivedAt: undefined,
        archiveReason: undefined,
        updatedAt: nowIso,
      };
      return {
        ...profile,
        tasks: profile.tasks.map((item) => (item.id === taskId ? updatedLimited : item)),
        updatedAt: nowIso,
      };
    }

    const nextCounts = { ...profile.dailyState.taskCounts };
    if (nextValue === 0) {
      delete nextCounts[taskId];
    } else {
      nextCounts[taskId] = nextValue;
    }

    return {
      ...profile,
      dailyState: {
        ...profile.dailyState,
        taskCounts: nextCounts,
      },
      updatedAt: nowIso,
    };
  });
}

export function completeAllCounterTask(
  state: AppState,
  taskId: string,
  now: Date,
): AppState {
  return toggleTaskCompletion(state, taskId, now);
}

function updateLimitedSubtasks(
  profile: Profile,
  task: LimitedTimeTask,
  subtaskId: string,
  updater: (sub: LimitedTimeSubtask) => LimitedTimeSubtask | null,
  nowIso: string,
): Profile {
  if (task.archivedAt || !task.subtasks || task.subtasks.length === 0) {
    return profile;
  }
  let changed = false;
  const nextSubtasks = task.subtasks.map((sub) => {
    if (sub.id !== subtaskId) {
      return sub;
    }
    const nextSub = updater(sub);
    if (!nextSub) {
      return sub;
    }
    changed = true;
    return nextSub;
  });
  if (!changed) {
    return profile;
  }

  const allCompleted = nextSubtasks.every((sub) => sub.completed);
  const updatedTask: LimitedTimeTask = {
    ...task,
    subtasks: nextSubtasks,
    completedAt: allCompleted ? (task.completedAt ?? nowIso) : undefined,
    completedGameDay: allCompleted
      ? (task.completedGameDay ?? profile.dailyState.gameDay)
      : undefined,
    archivedAt: undefined,
    archiveReason: undefined,
    updatedAt: nowIso,
  };

  return {
    ...profile,
    tasks: profile.tasks.map((item) => (item.id === task.id ? updatedTask : item)),
    updatedAt: nowIso,
  };
}

export function toggleSubtaskCompletion(
  state: AppState,
  taskId: string,
  subtaskId: string,
  now: Date,
): AppState {
  const nowIso = now.toISOString();

  return updateActiveProfile(state, now, (profile) => {
    const task = profile.tasks.find((item) => item.id === taskId);
    if (!task || !task.subtasks || task.subtasks.length === 0) {
      return profile;
    }

    if (task.kind === 'limited') {
      return updateLimitedSubtasks(
        profile,
        task,
        subtaskId,
        (sub) => {
          if (sub.completionMode.type === 'counter') {
            const done = sub.counterValue >= sub.completionMode.targetCount;
            return {
              ...sub,
              counterValue: done ? 0 : sub.completionMode.targetCount,
              completed: !done,
            };
          }
          return {
            ...sub,
            completed: !sub.completed,
            counterValue: 0,
          };
        },
        nowIso,
      );
    }

    const subtask = task.subtasks.find((item) => item.id === subtaskId);
    if (!subtask) {
      return profile;
    }

    const nextCompleted = { ...profile.dailyState.completedTaskIds };
    const nextCounts = { ...profile.dailyState.taskCounts };
    delete nextCompleted[taskId];
    delete nextCounts[taskId];

    if (subtask.completionMode.type === 'counter') {
      const current = getSubtaskCounterValue(subtask, profile.dailyState);
      if (current >= subtask.completionMode.targetCount) {
        delete nextCounts[subtask.id];
      } else {
        nextCounts[subtask.id] = subtask.completionMode.targetCount;
      }
      delete nextCompleted[subtask.id];
    } else {
      if (nextCompleted[subtask.id]) {
        delete nextCompleted[subtask.id];
      } else {
        nextCompleted[subtask.id] = true;
      }
      delete nextCounts[subtask.id];
    }

    return {
      ...profile,
      dailyState: {
        ...profile.dailyState,
        completedTaskIds: nextCompleted,
        taskCounts: nextCounts,
      },
      updatedAt: nowIso,
    };
  });
}

function clampCounterDelta(current: number, target: number, delta: number): number {
  const upperBound = Math.max(current, target);
  return Math.max(0, Math.min(upperBound, current + Math.trunc(delta)));
}

export function adjustSubtaskCounter(
  state: AppState,
  taskId: string,
  subtaskId: string,
  delta: number,
  now: Date,
): AppState {
  const nowIso = now.toISOString();

  return updateActiveProfile(state, now, (profile) => {
    const task = profile.tasks.find((item) => item.id === taskId);
    if (!task || !task.subtasks || task.subtasks.length === 0) {
      return profile;
    }

    if (task.kind === 'limited') {
      return updateLimitedSubtasks(
        profile,
        task,
        subtaskId,
        (sub) => {
          if (sub.completionMode.type !== 'counter') {
            return null;
          }
          const current = sub.counterValue;
          const target = sub.completionMode.targetCount;
          const nextValue = clampCounterDelta(current, target, delta);
          return {
            ...sub,
            counterValue: nextValue,
            completed: nextValue >= target,
          };
        },
        nowIso,
      );
    }

    const subtask = task.subtasks.find((item) => item.id === subtaskId);
    if (!subtask || subtask.completionMode.type !== 'counter') {
      return profile;
    }

    const current = getSubtaskCounterValue(subtask, profile.dailyState);
    const target = subtask.completionMode.targetCount;
    const nextValue = clampCounterDelta(current, target, delta);

    const nextCounts = { ...profile.dailyState.taskCounts };
    if (nextValue === 0) {
      delete nextCounts[subtask.id];
    } else {
      nextCounts[subtask.id] = nextValue;
    }

    const nextCompleted = { ...profile.dailyState.completedTaskIds };
    delete nextCompleted[taskId];

    return {
      ...profile,
      dailyState: {
        ...profile.dailyState,
        completedTaskIds: nextCompleted,
        taskCounts: nextCounts,
      },
      updatedAt: nowIso,
    };
  });
}

export function addGoal(
  state: AppState,
  draft: GoalDraft,
  now: Date,
): AppState {
  const title = draft.title.trim();
  if (!title) {
    return state;
  }
  const nowIso = now.toISOString();

  return updateActiveProfile(state, now, (profile) => {
    const newGoal: Goal = {
      id: createId('goal'),
      title,
      category: draft.category
        ? sanitizeGoalCategory(draft.category)
        : DEFAULT_GOAL_CATEGORY,
      icon: draft.icon ? sanitizeGoalIcon(draft.icon) : createDefaultGoalIcon(),
      progress: draft.progress
        ? sanitizeGoalProgress(draft.progress)
        : { mode: 'none' },
      targetDate: sanitizeGoalTargetDate(draft.targetDate),
      notes: draft.notes?.trim() ? draft.notes.trim() : undefined,
      completed: false,
      order: profile.goals.length,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return {
      ...profile,
      goals: [...profile.goals, newGoal],
      updatedAt: nowIso,
    };
  });
}

export function updateGoal(
  state: AppState,
  goalId: string,
  draft: GoalDraft,
  now: Date,
): AppState {
  const title = draft.title.trim();
  if (!title) {
    return state;
  }
  const nowIso = now.toISOString();

  return updateActiveProfile(state, now, (profile) => {
    const existing = profile.goals.find((goal) => goal.id === goalId);
    if (!existing) {
      return profile;
    }

    const updatedGoal: Goal = {
      ...existing,
      title,
      category:
        draft.category !== undefined
          ? sanitizeGoalCategory(draft.category)
          : existing.category,
      icon: draft.icon !== undefined ? sanitizeGoalIcon(draft.icon) : existing.icon,
      progress:
        draft.progress !== undefined
          ? sanitizeGoalProgress(draft.progress)
          : existing.progress,
      targetDate:
        'targetDate' in draft
          ? sanitizeGoalTargetDate(draft.targetDate)
          : existing.targetDate,
      notes:
        'notes' in draft
          ? draft.notes?.trim()
            ? draft.notes.trim()
            : undefined
          : existing.notes,
      updatedAt: nowIso,
    };

    return {
      ...profile,
      goals: profile.goals.map((goal) => (goal.id === goalId ? updatedGoal : goal)),
      updatedAt: nowIso,
    };
  });
}

export function updateGoalProgress(
  state: AppState,
  goalId: string,
  progress: GoalProgress,
  now: Date,
): AppState {
  const nowIso = now.toISOString();
  const sanitized = sanitizeGoalProgress(progress);

  return updateActiveProfile(state, now, (profile) => {
    if (!profile.goals.some((goal) => goal.id === goalId)) {
      return profile;
    }

    return {
      ...profile,
      goals: profile.goals.map((goal) =>
        goal.id === goalId
          ? {
              ...goal,
              progress: sanitized,
              updatedAt: nowIso,
            }
          : goal,
      ),
      updatedAt: nowIso,
    };
  });
}

export function toggleGoalCompleted(
  state: AppState,
  goalId: string,
  now: Date,
): AppState {
  const nowIso = now.toISOString();

  return updateActiveProfile(state, now, (profile) => {
    if (!profile.goals.some((goal) => goal.id === goalId)) {
      return profile;
    }

    return {
      ...profile,
      goals: profile.goals.map((goal) => {
        if (goal.id !== goalId) {
          return goal;
        }
        const nextCompleted = !goal.completed;
        return {
          ...goal,
          completed: nextCompleted,
          completedAt: nextCompleted ? nowIso : undefined,
          updatedAt: nowIso,
        };
      }),
      updatedAt: nowIso,
    };
  });
}

export function deleteGoal(
  state: AppState,
  goalId: string,
  now: Date,
): AppState {
  const nowIso = now.toISOString();
  let deletedKey: string | null = null;

  const nextState = updateActiveProfile(state, now, (profile) => {
    if (!profile.goals.some((goal) => goal.id === goalId)) {
      return profile;
    }
    deletedKey = `${profile.id}:${goalId}`;
    return {
      ...profile,
      goals: profile.goals.filter((goal) => goal.id !== goalId),
      updatedAt: nowIso,
    };
  });

  if (!deletedKey) {
    return nextState;
  }
  return withUpdatedTombstones(
    nextState,
    recordTombstones(nextState.tombstones, 'goals', [deletedKey], nowIso),
  );
}

export function updateSettings(
  state: AppState,
  patch: Partial<AppSettings>,
  now: Date,
): AppState {
  const nowIso = now.toISOString();
  const biWeeklyCalibration =
    'biWeeklyCalibration' in patch
      ? sanitizeBiWeeklyCalibration(patch.biWeeklyCalibration, nowIso)
      : state.settings.biWeeklyCalibration;
  const nextSettings: AppSettings = {
    theme: patch.theme !== undefined ? normalizeTheme(patch.theme) : state.settings.theme,
    resetOffsetMinutes:
      patch.resetOffsetMinutes !== undefined
        ? clampResetOffsetMinutes(patch.resetOffsetMinutes)
        : state.settings.resetOffsetMinutes,
    cycleAnchorWeekStart:
      patch.cycleAnchorWeekStart !== undefined
        ? sanitizeCycleAnchorWeekStart(patch.cycleAnchorWeekStart)
        : state.settings.cycleAnchorWeekStart,
    ...(biWeeklyCalibration ? { biWeeklyCalibration } : {}),
  };

  const updated: AppState = {
    ...state,
    updatedAt: nowIso,
    settings: nextSettings,
  };

  return reconcileGameDay(updated, now);
}

export interface DailyEvaluationContext {
  gameDay?: GameDay;
  cycleAnchorWeekStart?: GameDay;
  now?: Date;
}

export interface PartitionedProfileTasks {
  activeLimited: LimitedTimeTask[];
  activeRecurring: RecurringTask[];
  activeToday: ProfileTask[];
  archivedLimited: LimitedTimeTask[];
  paused: RecurringTask[];
  notScheduledToday: RecurringTask[];
}

export function partitionProfileTasks(
  profile: Profile,
  context: DailyEvaluationContext = {},
): PartitionedProfileTasks {
  const gameDay = context.gameDay ?? profile.dailyState.gameDay;
  const cycleAnchorWeekStart =
    context.cycleAnchorWeekStart ?? DEFAULT_CYCLE_ANCHOR_WEEK_START;
  const nowMs = context.now?.getTime();

  const sorted = profile.tasks.slice().sort((a, b) => a.order - b.order);
  const activeLimited: LimitedTimeTask[] = [];
  const activeRecurring: RecurringTask[] = [];
  const archivedLimited: LimitedTimeTask[] = [];
  const paused: RecurringTask[] = [];
  const notScheduledToday: RecurringTask[] = [];

  for (const task of sorted) {
    if (task.kind === 'limited') {
      const isExpiredNow =
        nowMs !== undefined && Date.parse(task.deadlineAt) <= nowMs;
      const isCompletedOnPriorDay =
        Boolean(task.completedAt) &&
        task.completedGameDay !== undefined &&
        task.completedGameDay !== gameDay;
      if (task.archivedAt || isExpiredNow || isCompletedOnPriorDay) {
        archivedLimited.push(task);
      } else {
        activeLimited.push(task);
      }
      continue;
    }

    if (task.paused) {
      paused.push(task);
    } else if (
      isRecurringTaskScheduledForGameDay(task, gameDay, { cycleAnchorWeekStart })
    ) {
      activeRecurring.push(task);
    } else {
      notScheduledToday.push(task);
    }
  }

  archivedLimited.sort((a, b) => {
    const aTime = Date.parse(a.archivedAt ?? a.deadlineAt);
    const bTime = Date.parse(b.archivedAt ?? b.deadlineAt);
    return bTime - aTime;
  });

  return {
    activeLimited,
    activeRecurring,
    activeToday: [...activeLimited, ...activeRecurring],
    archivedLimited,
    paused,
    notScheduledToday,
  };
}

function countTaskProgressUnits(
  task: ProfileTask,
  dailyState: DailyState,
): { completed: number; total: number } {
  const subtaskProgress = getTaskSubtaskProgress(task, dailyState);
  if (subtaskProgress) {
    return subtaskProgress;
  }
  return {
    completed: isTaskCompleted(task, dailyState) ? 1 : 0,
    total: 1,
  };
}

export function calculateDailyProgress(
  profile: Profile,
  context: DailyEvaluationContext = {},
): DailyProgress {
  const gameDay = context.gameDay ?? profile.dailyState.gameDay;
  const { activeLimited, activeRecurring, archivedLimited } =
    partitionProfileTasks(profile, context);

  const completedLimitedArchivedToday = archivedLimited.filter(
    (task) =>
      task.archiveReason === 'completed' && task.completedGameDay === gameDay,
  );

  let total = 0;
  let completed = 0;

  for (const task of activeLimited) {
    const units = countTaskProgressUnits(task, profile.dailyState);
    total += units.total;
    completed += units.completed;
  }

  for (const task of completedLimitedArchivedToday) {
    const units = countTaskProgressUnits(task, profile.dailyState);
    total += units.total;
    completed += units.completed;
  }

  for (const task of activeRecurring) {
    const units = countTaskProgressUnits(task, profile.dailyState);
    total += units.total;
    completed += units.completed;
  }

  if (total === 0) {
    return { completed: 0, total: 0, percentage: 0 };
  }

  return {
    completed,
    total,
    percentage: Math.round((completed / total) * 100),
  };
}

export interface HistoryBarDay {
  gameDay: GameDay;
  shortLabel: string;
  weekdayLabel: string;
  completed: number;
  total: number;
  percentage: number;
  hasData: boolean;
  isToday: boolean;
}

export interface HistorySummary {
  days: HistoryBarDay[];
  currentStreak: number;
  perfectDaysCount: number;
  averagePercentage: number | null;
}

function formatShortGameDay(gameDay: GameDay): string {
  return gameDay.slice(5); // MM-DD
}

export function calculateHistorySummary(
  profile: Profile,
  context: DailyEvaluationContext = {},
): HistorySummary {
  const currentGameDay = context.gameDay ?? profile.dailyState.gameDay;
  const todayProgress = calculateDailyProgress(profile, context);

  const historyMap = new Map<GameDay, DailyHistoryEntry>();
  for (const entry of profile.history) {
    if (entry.gameDay < currentGameDay) {
      historyMap.set(entry.gameDay, entry);
    }
  }

  // Build chart days: strictly a rolling 7-day window ending today (at most 6 prior days + today = 7 bars).
  const sortedPast = [...historyMap.values()]
    .sort((a, b) => a.gameDay.localeCompare(b.gameDay))
    .slice(-MAX_HISTORY_DAYS);

  const pastWindowSize = MAX_HISTORY_DAYS - 1;
  const windowDays = new Set<GameDay>();
  for (let i = pastWindowSize; i >= 1; i--) {
    windowDays.add(addGameDays(currentGameDay, -i));
  }
  for (const entry of sortedPast) {
    windowDays.add(entry.gameDay);
  }
  const orderedPastDays = [...windowDays]
    .sort((a, b) => a.localeCompare(b))
    .slice(-pastWindowSize);

  const pastSlots: HistoryBarDay[] = orderedPastDays.map((day) => {
    const entry = historyMap.get(day);
    const weekday = getGameDayWeekday(day);
    return {
      gameDay: day,
      shortLabel: formatShortGameDay(day),
      weekdayLabel: `周${WEEKDAY_SHORT_LABELS[weekday]}`,
      completed: entry?.completed ?? 0,
      total: entry?.total ?? 0,
      percentage: entry?.percentage ?? 0,
      hasData: Boolean(entry && entry.total > 0),
      isToday: false,
    };
  });

  const todayWeekday = getGameDayWeekday(currentGameDay);
  const todaySlot: HistoryBarDay = {
    gameDay: currentGameDay,
    shortLabel: formatShortGameDay(currentGameDay),
    weekdayLabel: `周${WEEKDAY_SHORT_LABELS[todayWeekday]}`,
    completed: todayProgress.completed,
    total: todayProgress.total,
    percentage: todayProgress.percentage,
    hasData: todayProgress.total > 0,
    isToday: true,
  };

  const days = [...pastSlots, todaySlot].slice(-MAX_HISTORY_DAYS);

  // Streak: consecutive 100% Game Days ending at today (or yesterday if today is not yet 100%)
  const todayPerfect =
    todayProgress.total > 0 && todayProgress.completed === todayProgress.total;
  let currentStreak = todayPerfect ? 1 : 0;
  let cursor = addGameDays(currentGameDay, -1);
  while (true) {
    const entry = historyMap.get(cursor);
    if (!entry || entry.total <= 0 || entry.completed < entry.total) {
      break;
    }
    currentStreak += 1;
    cursor = addGameDays(cursor, -1);
  }

  const perfectPastCount = sortedPast.filter(
    (entry) => entry.total > 0 && entry.completed === entry.total,
  ).length;
  const perfectDaysCount = perfectPastCount + (todayPerfect ? 1 : 0);

  // Average percentage across recorded past days with tasks (or today if no past days yet)
  const pastWithTasks = sortedPast.filter((entry) => entry.total > 0);
  let averagePercentage: number | null = null;
  if (pastWithTasks.length > 0) {
    const sum = pastWithTasks.reduce((acc, item) => acc + item.percentage, 0);
    averagePercentage = Math.round(sum / pastWithTasks.length);
  } else if (todayProgress.total > 0) {
    averagePercentage = todayProgress.percentage;
  }

  return {
    days,
    currentStreak,
    perfectDaysCount,
    averagePercentage,
  };
}

export function addWatchedServers(
  state: AppState,
  specs: readonly WatchedServerSpec[],
  now: Date,
): AppState {
  if (specs.length === 0) {
    return state;
  }
  const nowIso = now.toISOString();
  const clearedKeys: string[] = [];

  const nextState = updateActiveProfile(state, now, (profile) => {
    const nextAddedAt: Record<string, string> = {
      ...(profile.watchedServersAddedAt ?? {}),
    };
    for (const spec of specs) {
      const specKey = watchedServerSpecKey(spec);
      nextAddedAt[specKey] = nowIso;
      clearedKeys.push(`${profile.id}:${specKey}`);
    }
    return {
      ...profile,
      watchedServers: deduplicateWatchedServerSpecs([
        ...profile.watchedServers,
        ...specs,
      ]),
      watchedServersAddedAt: nextAddedAt,
      updatedAt: nowIso,
    };
  });

  return withUpdatedTombstones(
    nextState,
    clearTombstones(nextState.tombstones, 'watchedServers', clearedKeys),
  );
}

export function removeWatchedServer(
  state: AppState,
  index: number,
  now: Date,
): AppState {
  const nowIso = now.toISOString();
  let deletedKey: string | null = null;

  const nextState = updateActiveProfile(state, now, (profile) => {
    if (index < 0 || index >= profile.watchedServers.length) {
      return profile;
    }
    const removedSpec = profile.watchedServers[index];
    const specKey = watchedServerSpecKey(removedSpec);
    deletedKey = `${profile.id}:${specKey}`;

    let nextAddedAt = profile.watchedServersAddedAt;
    if (nextAddedAt && specKey in nextAddedAt) {
      const copy = { ...nextAddedAt };
      delete copy[specKey];
      nextAddedAt = Object.keys(copy).length > 0 ? copy : undefined;
    }

    const { watchedServersAddedAt: _oldAddedAt, ...restProfile } = profile;
    return {
      ...restProfile,
      watchedServers: profile.watchedServers.filter((_, idx) => idx !== index),
      ...(nextAddedAt ? { watchedServersAddedAt: nextAddedAt } : {}),
      updatedAt: nowIso,
    };
  });

  if (!deletedKey) {
    return nextState;
  }
  return withUpdatedTombstones(
    nextState,
    recordTombstones(nextState.tombstones, 'watchedServers', [deletedKey], nowIso),
  );
}

export function applyScopedServerSync(
  state: AppState,
  matchedServers: Readonly<Record<string, ScopedServerRecord>>,
  now: Date,
): AppState {
  const reconciled = reconcileGameDay(state, now);
  const nowIso = now.toISOString();
  const allowedIds = new Set(collectAllScopedServerIds(reconciled.profiles));

  const nextScopedServers: Record<string, ScopedServerRecord> = {};

  // Keep existing records that remain in scope
  for (const [key, existing] of Object.entries(reconciled.scopedServers)) {
    if (allowedIds.has(existing.serverId)) {
      nextScopedServers[key] = existing;
    }
  }

  // Merge newly synced servers strictly within the allowed scoped union, preserving manualCalibration
  for (const record of Object.values(matchedServers)) {
    if (!allowedIds.has(record.serverId)) {
      continue;
    }
    const key = String(record.serverId);
    const prev = nextScopedServers[key];
    nextScopedServers[key] = {
      ...record,
      ...(prev?.manualCalibration ? { manualCalibration: prev.manualCalibration } : {}),
      ...(prev?.biWeeklyCalibration
        ? { biWeeklyCalibration: prev.biWeeklyCalibration }
        : {}),
      updatedAt: nowIso,
    };
  }

  return {
    ...reconciled,
    updatedAt: nowIso,
    scopedServers: nextScopedServers,
    lastServerSyncAt: nowIso,
  };
}

export function setServerManualCalibration(
  state: AppState,
  serverId: number,
  calibration: ServerManualCalibration,
  now: Date,
): AppState {
  const validId = parseServerId(serverId);
  if (validId === undefined) {
    return state;
  }
  const reconciled = reconcileGameDay(state, now);
  const nowIso = now.toISOString();
  const key = String(validId);
  const prev = reconciled.scopedServers[key];

  const nextRecord: ScopedServerRecord = {
    serverId: validId,
    ...(prev?.createdAt ? { createdAt: prev.createdAt } : {}),
    ...(prev?.seasonStarts ? { seasonStarts: prev.seasonStarts } : {}),
    ...(prev?.syncedAt ? { syncedAt: prev.syncedAt } : {}),
    source: prev?.source ?? 'manual',
    manualCalibration: {
      ...calibration,
      updatedAt: nowIso,
    },
    ...(prev?.biWeeklyCalibration
      ? { biWeeklyCalibration: prev.biWeeklyCalibration }
      : {}),
    updatedAt: nowIso,
  };

  const nextTombstones = clearTombstones(
    reconciled.tombstones,
    'serverCalibrations',
    [key],
  );

  return withUpdatedTombstones(
    {
      ...reconciled,
      updatedAt: nowIso,
      scopedServers: {
        ...reconciled.scopedServers,
        [key]: nextRecord,
      },
    },
    nextTombstones,
  );
}

export function clearServerManualCalibration(
  state: AppState,
  serverId: number,
  now: Date,
): AppState {
  const validId = parseServerId(serverId);
  if (validId === undefined) {
    return state;
  }
  const reconciled = reconcileGameDay(state, now);
  const key = String(validId);
  const prev = reconciled.scopedServers[key];
  if (!prev || !prev.manualCalibration) {
    return reconciled;
  }
  const nowIso = now.toISOString();
  const nextScopedServers = { ...reconciled.scopedServers };

  if (prev.createdAt || prev.biWeeklyCalibration) {
    const { manualCalibration: _removed, ...rest } = prev;
    nextScopedServers[key] = {
      ...rest,
      updatedAt: nowIso,
    };
  } else {
    delete nextScopedServers[key];
  }

  const nextTombstones = recordTombstones(
    reconciled.tombstones,
    'serverCalibrations',
    [key],
    nowIso,
  );

  return withUpdatedTombstones(
    {
      ...reconciled,
      updatedAt: nowIso,
      scopedServers: nextScopedServers,
    },
    nextTombstones,
  );
}

/**
 * Flips the bi-weekly alternating event parity (Zombie Invasion <-> General's Trial)
 * by pinning the opposite cycle onto the current week for the given server,
 * or onto global settings when no home server is configured.
 */
export function flipBiWeeklyEventSchedule(
  state: AppState,
  serverId: number | undefined,
  now: Date,
): AppState {
  const reconciled = reconcileGameDay(state, now);
  const serverGameDay = getServerGameDay(now);
  const nowIso = now.toISOString();

  if (serverId !== undefined) {
    const validId = parseServerId(serverId);
    if (validId === undefined) {
      return state;
    }
    const key = String(validId);
    const prev = reconciled.scopedServers[key];
    const snap = evaluateServerSnapshot(validId, prev, now);
    const current = getBiWeeklyEventSchedule(serverGameDay, snap.createdGameDay, {
      calibration: prev?.biWeeklyCalibration,
    });
    const flippedCycle: BiWeeklyCycleKind =
      current.thisWeek.cycle === 'zombie' ? 'general' : 'zombie';
    const nextCalibration: BiWeeklyCalibration = {
      anchorWeekStart: current.thisWeek.weekStart,
      cycle: flippedCycle,
      updatedAt: nowIso,
    };

    const nextRecord: ScopedServerRecord = {
      serverId: validId,
      ...(prev?.createdAt ? { createdAt: prev.createdAt } : {}),
      ...(prev?.seasonStarts ? { seasonStarts: prev.seasonStarts } : {}),
      ...(prev?.syncedAt ? { syncedAt: prev.syncedAt } : {}),
      source: prev?.source ?? 'manual',
      ...(prev?.manualCalibration
        ? { manualCalibration: prev.manualCalibration }
        : {}),
      biWeeklyCalibration: nextCalibration,
      updatedAt: nowIso,
    };

    return {
      ...reconciled,
      updatedAt: nowIso,
      scopedServers: {
        ...reconciled.scopedServers,
        [key]: nextRecord,
      },
    };
  }

  const current = getBiWeeklyEventSchedule(serverGameDay, null, {
    calibration: reconciled.settings.biWeeklyCalibration,
  });
  const flippedCycle: BiWeeklyCycleKind =
    current.thisWeek.cycle === 'zombie' ? 'general' : 'zombie';
  const nextCalibration: BiWeeklyCalibration = {
    anchorWeekStart: current.thisWeek.weekStart,
    cycle: flippedCycle,
    updatedAt: nowIso,
  };

  return {
    ...reconciled,
    updatedAt: nowIso,
    settings: {
      ...reconciled.settings,
      biWeeklyCalibration: nextCalibration,
    },
  };
}

export function importTaskDefinitionsToActiveProfile(
  state: AppState,
  definitions: readonly TemplateTaskDefinition[],
  now: Date,
): AppState {
  if (definitions.length === 0) {
    return state;
  }
  const nowIso = now.toISOString();
  const nowMs = now.getTime();

  return updateActiveProfile(state, now, (profile) => {
    const clonedTasks: ProfileTask[] = [];
    let nextOrder = profile.tasks.length;

    for (const rawDef of definitions) {
      const def = cloneTemplateTaskDefinition(rawDef);
      if (def.kind === 'limited') {
        if (!isValidIsoTimestamp(def.deadlineAt)) {
          continue;
        }
        const normalizedDeadline = new Date(Date.parse(def.deadlineAt)).toISOString();
        const isExpired = Date.parse(normalizedDeadline) <= nowMs;
        const limitedSubtasks: LimitedTimeSubtask[] | undefined =
          def.subtasks && def.subtasks.length > 0
            ? def.subtasks.map((sub) => ({
                id: createSubtaskId(),
                title: sub.title,
                ...(sub.notes ? { notes: sub.notes } : {}),
                completionMode: sanitizeCompletionMode(sub.completionMode),
                completed: false,
                counterValue: 0,
              }))
            : undefined;
        clonedTasks.push({
          id: createId('task'),
          kind: 'limited',
          title: def.title,
          ...(def.notes ? { notes: def.notes } : {}),
          category: sanitizeTaskCategory(def.category),
          icon: sanitizeTaskIcon(def.icon),
          completionMode: sanitizeCompletionMode(def.completionMode),
          ...(limitedSubtasks ? { subtasks: limitedSubtasks } : {}),
          deadlineAt: normalizedDeadline,
          counterValue: 0,
          ...(isExpired
            ? { archivedAt: nowIso, archiveReason: 'expired' as const }
            : {}),
          order: nextOrder++,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      } else {
        const recurringSubtasks: RecurringSubtask[] | undefined =
          def.subtasks && def.subtasks.length > 0
            ? def.subtasks.map((sub) => ({
                id: createSubtaskId(),
                title: sub.title,
                ...(sub.notes ? { notes: sub.notes } : {}),
                completionMode: sanitizeCompletionMode(sub.completionMode),
              }))
            : undefined;
        clonedTasks.push({
          id: createId('task'),
          kind: 'recurring',
          title: def.title,
          ...(def.notes ? { notes: def.notes } : {}),
          category: sanitizeTaskCategory(def.category),
          icon: sanitizeTaskIcon(def.icon),
          completionMode: sanitizeCompletionMode(def.completionMode),
          ...(recurringSubtasks ? { subtasks: recurringSubtasks } : {}),
          recurrence: sanitizeRecurrenceRule(def.recurrence, profile.dailyState.gameDay),
          ...(sanitizeTimeWindow(def.timeWindow)
            ? { timeWindow: sanitizeTimeWindow(def.timeWindow) }
            : {}),
          ...(sanitizeEffectiveRange(def.effectiveRange)
            ? { effectiveRange: sanitizeEffectiveRange(def.effectiveRange) }
            : {}),
          paused: Boolean(def.paused),
          order: nextOrder++,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }

    if (clonedTasks.length === 0) {
      return profile;
    }

    return {
      ...profile,
      tasks: [...profile.tasks, ...clonedTasks],
      updatedAt: nowIso,
    };
  });
}

export function importPresetsToActiveProfile(
  state: AppState,
  presetIds: readonly string[],
  now: Date,
): AppState {
  if (presetIds.length === 0) {
    return state;
  }
  const idSet = new Set(presetIds);
  const definitions = BUILTIN_LAST_WAR_PRESETS.filter((preset) =>
    idSet.has(preset.id),
  ).map(presetItemToTaskDefinition);

  return importTaskDefinitionsToActiveProfile(state, definitions, now);
}

export function saveProfileAsCustomTemplate(
  state: AppState,
  draft: CustomTemplateDraft,
  now: Date,
): AppState {
  const name = draft.name.trim();
  if (!name) {
    return state;
  }
  const reconciled = reconcileGameDay(state, now);
  const activeProfile = getActiveProfile(reconciled);
  const nowMs = now.getTime();
  const eligibleTasks = activeProfile.tasks
    .filter(
      (task) =>
        !(
          task.kind === 'limited' &&
          (Boolean(task.archivedAt) ||
            Boolean(task.completedAt) ||
            Date.parse(task.deadlineAt) <= nowMs)
        ),
    )
    .slice()
    .sort((a, b) => a.order - b.order);
  const selectedTasks =
    draft.taskIds && draft.taskIds.length > 0
      ? eligibleTasks.filter((task) => draft.taskIds!.includes(task.id))
      : eligibleTasks;

  if (selectedTasks.length === 0) {
    return reconciled;
  }

  const nowIso = now.toISOString();
  const description = draft.description?.trim() ? draft.description.trim() : undefined;
  const newTemplate: CustomTemplate = {
    id: createId('tpl'),
    name,
    ...(description ? { description } : {}),
    tasks: selectedTasks.map(profileTaskToTemplateDefinition),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    ...reconciled,
    updatedAt: nowIso,
    customTemplates: [...reconciled.customTemplates, newTemplate],
  };
}

export function deleteCustomTemplate(
  state: AppState,
  templateId: string,
  now: Date,
): AppState {
  const reconciled = reconcileGameDay(state, now);
  if (!reconciled.customTemplates.some((tpl) => tpl.id === templateId)) {
    return reconciled;
  }
  const nowIso = now.toISOString();
  const nextTombstones = recordTombstones(
    reconciled.tombstones,
    'customTemplates',
    [templateId],
    nowIso,
  );
  return withUpdatedTombstones(
    {
      ...reconciled,
      updatedAt: nowIso,
      customTemplates: reconciled.customTemplates.filter((tpl) => tpl.id !== templateId),
    },
    nextTombstones,
  );
}

export function importCustomTemplateToActiveProfile(
  state: AppState,
  templateId: string,
  selectedIndices: readonly number[] | undefined,
  now: Date,
): AppState {
  const template = state.customTemplates.find((tpl) => tpl.id === templateId);
  if (!template) {
    return state;
  }
  const definitions =
    selectedIndices !== undefined
      ? template.tasks.filter((_, idx) => selectedIndices.includes(idx))
      : template.tasks;
  return importTaskDefinitionsToActiveProfile(state, definitions, now);
}

export function importFromTaskPoolToActiveProfile(
  state: AppState,
  poolItemIds: readonly string[],
  now: Date,
): AppState {
  if (poolItemIds.length === 0) {
    return state;
  }
  const idSet = new Set(poolItemIds);
  const definitions: TemplateTaskDefinition[] = state.taskPool
    .filter((item) => idSet.has(item.id))
    .map((item) => cloneTemplateTaskDefinition(item));
  return importTaskDefinitionsToActiveProfile(state, definitions, now);
}

export function updateTaskPoolItem(
  state: AppState,
  poolItemId: string,
  patch: RecurringTaskDraft | LimitedTimeTaskDraft,
  now: Date,
): AppState {
  const title = patch.title.trim();
  if (!title) {
    return state;
  }
  const reconciled = reconcileGameDay(state, now);
  const existing = reconciled.taskPool.find((item) => item.id === poolItemId);
  if (!existing) {
    return reconciled;
  }
  const nowIso = now.toISOString();
  const activeProfile = getActiveProfile(reconciled);

  let updatedItem: TaskPoolItem;
  if (existing.kind === 'limited') {
    const limitedPatch = patch as LimitedTimeTaskDraft;
    const { subtasks: _prevSubtasks, ...restExisting } = existing;
    const nextSubtasks =
      'subtasks' in limitedPatch
        ? normalizeTemplateSubtasks(limitedPatch.subtasks)
        : existing.subtasks;
    const deadlineAt = isValidIsoTimestamp(limitedPatch.deadlineAt)
      ? new Date(Date.parse(limitedPatch.deadlineAt)).toISOString()
      : existing.deadlineAt;
    updatedItem = {
      ...restExisting,
      title,
      notes:
        'notes' in limitedPatch
          ? limitedPatch.notes?.trim()
            ? limitedPatch.notes.trim()
            : undefined
          : existing.notes,
      category:
        limitedPatch.category !== undefined
          ? sanitizeTaskCategory(limitedPatch.category)
          : existing.category,
      icon:
        limitedPatch.icon !== undefined
          ? sanitizeTaskIcon(limitedPatch.icon)
          : existing.icon,
      completionMode:
        limitedPatch.completionMode !== undefined
          ? sanitizeCompletionMode(limitedPatch.completionMode)
          : existing.completionMode,
      ...(nextSubtasks ? { subtasks: nextSubtasks } : {}),
      deadlineAt,
      updatedAt: nowIso,
    };
  } else {
    const recurringPatch = patch as RecurringTaskDraft;
    const { subtasks: _prevSubtasks, ...restExisting } = existing;
    const nextSubtasks =
      'subtasks' in recurringPatch
        ? normalizeTemplateSubtasks(recurringPatch.subtasks)
        : existing.subtasks;
    updatedItem = {
      ...restExisting,
      title,
      notes:
        'notes' in recurringPatch
          ? recurringPatch.notes?.trim()
            ? recurringPatch.notes.trim()
            : undefined
          : existing.notes,
      category:
        recurringPatch.category !== undefined
          ? sanitizeTaskCategory(recurringPatch.category)
          : existing.category,
      icon:
        recurringPatch.icon !== undefined
          ? sanitizeTaskIcon(recurringPatch.icon)
          : existing.icon,
      completionMode:
        recurringPatch.completionMode !== undefined
          ? sanitizeCompletionMode(recurringPatch.completionMode)
          : existing.completionMode,
      ...(nextSubtasks ? { subtasks: nextSubtasks } : {}),
      recurrence:
        recurringPatch.recurrence !== undefined
          ? sanitizeRecurrenceRule(
              recurringPatch.recurrence,
              activeProfile.dailyState.gameDay,
            )
          : existing.recurrence,
      timeWindow:
        'timeWindow' in recurringPatch
          ? sanitizeTimeWindow(recurringPatch.timeWindow)
          : existing.timeWindow,
      effectiveRange:
        'effectiveRange' in recurringPatch
          ? sanitizeEffectiveRange(recurringPatch.effectiveRange)
          : existing.effectiveRange,
      paused:
        recurringPatch.paused !== undefined
          ? Boolean(recurringPatch.paused)
          : existing.paused,
      updatedAt: nowIso,
    };
  }

  return {
    ...reconciled,
    updatedAt: nowIso,
    taskPool: reconciled.taskPool.map((item) =>
      item.id === poolItemId ? updatedItem : item,
    ),
  };
}

export function deleteTaskPoolItem(
  state: AppState,
  poolItemId: string,
  now: Date,
): AppState {
  const reconciled = reconcileGameDay(state, now);
  if (!reconciled.taskPool.some((item) => item.id === poolItemId)) {
    return reconciled;
  }
  const nowIso = now.toISOString();
  const nextTombstones = recordTombstones(
    reconciled.tombstones,
    'taskPool',
    [poolItemId],
    nowIso,
  );
  return withUpdatedTombstones(
    {
      ...reconciled,
      updatedAt: nowIso,
      taskPool: reconciled.taskPool.filter((item) => item.id !== poolItemId),
    },
    nextTombstones,
  );
}
