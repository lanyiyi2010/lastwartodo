import type { FetchFn, StorageAdapter } from '../env/types';
import { type GameDay, getGameDaySnapshot } from './schedule';
import {
  SERVER_EXCHANGE_FILENAME,
  type ScopedServerSyncResult,
  type ServerExchangePayload,
  buildServerExchangeRequestPayload,
  deduplicateWatchedServerSpecs,
  parseRawServerExchangeDocument,
  parseServerExchangePayload,
  watchedServerSpecKey,
} from './serverIntelligence';
import {
  DEFAULT_PROFILE_ID,
  DEFAULT_PROFILE_NAME,
  MAX_HISTORY_DAYS,
  SCHEMA_VERSION,
  getTaskPoolSignature,
  reconcileGameDay,
  sanitizeAppState,
  sanitizeSyncTombstones,
} from './store';
import type {
  AppState,
  CustomTemplate,
  DailyHistoryEntry,
  DailyState,
  Goal,
  LimitedTaskArchiveReason,
  LimitedTimeSubtask,
  LimitedTimeTask,
  Profile,
  ProfilePreferences,
  ProfileTask,
  ScopedServerRecord,
  SyncTombstones,
  TaskPoolItem,
  WatchedServerSpec,
} from './types';

export const GIST_SYNC_STORAGE_KEY = 'lastwar-todo:gist-sync:v1';
export const GIST_SYNC_FILENAME = 'lastwar-todo-state.json';
export const GIST_API_BASE = 'https://api.github.com/gists';

export interface GistSyncConfig {
  token: string;
  gistId: string;
  autoSyncEnabled: boolean;
  lastSyncedRemoteUpdatedAt?: string;
  lastSyncedStateUpdatedAt?: string;
}

export type BackupParseResult =
  | { ok: true; state: AppState }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function createDefaultSyncConfig(): GistSyncConfig {
  return {
    token: '',
    gistId: '',
    autoSyncEnabled: true,
  };
}

export function hasSyncCredentials(config: GistSyncConfig): boolean {
  return config.token.trim().length > 0;
}

export function loadSyncConfig(storage: StorageAdapter): GistSyncConfig {
  const raw = storage.getItem(GIST_SYNC_STORAGE_KEY);
  if (!raw) {
    return createDefaultSyncConfig();
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return createDefaultSyncConfig();
    }
    const token = typeof parsed.token === 'string' ? parsed.token.trim() : '';
    const gistId = typeof parsed.gistId === 'string' ? parsed.gistId.trim() : '';
    const autoSyncEnabled =
      typeof parsed.autoSyncEnabled === 'boolean' ? parsed.autoSyncEnabled : true;
    const lastSyncedRemoteUpdatedAt =
      typeof parsed.lastSyncedRemoteUpdatedAt === 'string' &&
      parsed.lastSyncedRemoteUpdatedAt.trim()
        ? parsed.lastSyncedRemoteUpdatedAt.trim()
        : undefined;
    const lastSyncedStateUpdatedAt =
      typeof parsed.lastSyncedStateUpdatedAt === 'string' &&
      parsed.lastSyncedStateUpdatedAt.trim()
        ? parsed.lastSyncedStateUpdatedAt.trim()
        : undefined;

    return {
      token,
      gistId,
      autoSyncEnabled,
      ...(lastSyncedRemoteUpdatedAt ? { lastSyncedRemoteUpdatedAt } : {}),
      ...(lastSyncedStateUpdatedAt ? { lastSyncedStateUpdatedAt } : {}),
    };
  } catch {
    return createDefaultSyncConfig();
  }
}

export function saveSyncConfig(
  storage: StorageAdapter,
  config: GistSyncConfig,
): GistSyncConfig {
  const normalized: GistSyncConfig = {
    token: config.token.trim(),
    gistId: config.gistId.trim(),
    autoSyncEnabled: Boolean(config.autoSyncEnabled),
    ...(config.lastSyncedRemoteUpdatedAt?.trim()
      ? { lastSyncedRemoteUpdatedAt: config.lastSyncedRemoteUpdatedAt.trim() }
      : {}),
    ...(config.lastSyncedStateUpdatedAt?.trim()
      ? { lastSyncedStateUpdatedAt: config.lastSyncedStateUpdatedAt.trim() }
      : {}),
  };
  storage.setItem(GIST_SYNC_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

export function clearSyncConfig(storage: StorageAdapter): void {
  storage.removeItem(GIST_SYNC_STORAGE_KEY);
}

/**
 * Strictly picks ONLY valid AppState schema keys so local credentials
 * (GitHub PAT, Gist ID, sync metadata) can never be serialized into Gist
 * payloads or exported JSON backups.
 */
export function stripStateToCleanPayload(state: AppState): AppState {
  const cleanTombstones = sanitizeSyncTombstones(state.tombstones);
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: state.updatedAt,
    activeProfileId: state.activeProfileId,
    settings: {
      theme: state.settings.theme,
      resetOffsetMinutes: state.settings.resetOffsetMinutes,
      cycleAnchorWeekStart: state.settings.cycleAnchorWeekStart,
      ...(state.settings.biWeeklyCalibration
        ? { biWeeklyCalibration: state.settings.biWeeklyCalibration }
        : {}),
    },
    profiles: state.profiles,
    taskPool: state.taskPool,
    customTemplates: state.customTemplates,
    scopedServers: state.scopedServers,
    ...(state.lastServerSyncAt ? { lastServerSyncAt: state.lastServerSyncAt } : {}),
    ...(cleanTombstones ? { tombstones: cleanTombstones } : {}),
  };
}

export function serializeSyncedState(state: AppState): string {
  return JSON.stringify(stripStateToCleanPayload(state), null, 2);
}

export function parseSyncedStateJson(
  rawJson: string,
  now: Date,
  options: { reconcile?: boolean } = {},
): BackupParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      error: '无法解析 JSON 文件，请确认文件内容完整且格式正确。',
    };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      error: '备份文件格式无效：根节点必须是 JSON 对象。',
    };
  }

  if (typeof parsed.schemaVersion !== 'number' || !Number.isFinite(parsed.schemaVersion)) {
    return {
      ok: false,
      error: '备份文件格式无效：缺少有效的 schemaVersion 字段。',
    };
  }

  if (!Array.isArray(parsed.profiles) || parsed.profiles.length === 0) {
    return {
      ok: false,
      error: '备份文件格式无效：缺少至少一个有效的角色档案数据。',
    };
  }

  const sanitized = sanitizeAppState(parsed, now, {
    reconcile: options.reconcile ?? true,
  });
  if (!sanitized) {
    return {
      ok: false,
      error: '备份文件中的角色档案数据已损坏或无法识别。',
    };
  }

  return { ok: true, state: sanitized };
}

export function parseImportedBackup(rawJson: string, now: Date): BackupParseResult {
  return parseSyncedStateJson(rawJson, now, { reconcile: true });
}

export type SyncDecision = 'push' | 'pull' | 'conflict' | 'up-to-date';

export interface EvaluateSyncDecisionInput {
  localState: AppState;
  remoteState: AppState | null;
  remoteGistUpdatedAt: string;
  config: GistSyncConfig;
}

export function compareIsoTimestamps(a?: string, b?: string): number {
  const aMs = a ? Date.parse(a) : Number.NaN;
  const bMs = b ? Date.parse(b) : Number.NaN;
  const aValid = !Number.isNaN(aMs);
  const bValid = !Number.isNaN(bMs);
  if (aValid && bValid) {
    if (aMs > bMs) return 1;
    if (aMs < bMs) return -1;
    return 0;
  }
  if (aValid) return 1;
  if (bValid) return -1;
  return 0;
}

export function isPristineLocalState(state: AppState): boolean {
  if (
    state.profiles.length !== 1 ||
    state.taskPool.length > 0 ||
    state.customTemplates.length > 0 ||
    Object.keys(state.scopedServers).length > 0 ||
    state.settings.biWeeklyCalibration !== undefined
  ) {
    return false;
  }
  const only = state.profiles[0];
  return (
    only.id === DEFAULT_PROFILE_ID &&
    only.name === DEFAULT_PROFILE_NAME &&
    only.homeServerId === undefined &&
    only.watchedServers.length === 0 &&
    only.tasks.length === 0 &&
    only.goals.length === 0 &&
    only.history.length === 0
  );
}

export function hasLocalUnsyncedChanges(
  localState: AppState,
  config: GistSyncConfig,
): boolean {
  if (config.lastSyncedStateUpdatedAt) {
    return localState.updatedAt !== config.lastSyncedStateUpdatedAt;
  }
  return !isPristineLocalState(localState);
}

export function hasRemoteChanges(
  remoteState: AppState | null,
  remoteGistUpdatedAt: string,
  config: GistSyncConfig,
): boolean {
  if (!remoteState) {
    return false;
  }
  if (!config.lastSyncedRemoteUpdatedAt) {
    return true;
  }
  // When lastSyncedStateUpdatedAt is known, compare the primary state file's own
  // updatedAt so edits to sibling Gist files (such as lastwar-server-exchange.json)
  // never trigger false merge conflicts on lastwar-todo-state.json.
  if (config.lastSyncedStateUpdatedAt) {
    if (remoteState.updatedAt === config.lastSyncedStateUpdatedAt) {
      return false;
    }
    return compareIsoTimestamps(remoteState.updatedAt, config.lastSyncedStateUpdatedAt) > 0;
  }
  if (compareIsoTimestamps(remoteGistUpdatedAt, config.lastSyncedRemoteUpdatedAt) > 0) {
    return true;
  }
  return false;
}

export function evaluateSyncDecision({
  localState,
  remoteState,
  remoteGistUpdatedAt,
  config,
}: EvaluateSyncDecisionInput): SyncDecision {
  if (!remoteState) {
    return 'push';
  }

  // If local and remote already hold identical serialized state, nothing to do
  if (
    localState.updatedAt === remoteState.updatedAt &&
    serializeSyncedState(localState) === serializeSyncedState(remoteState)
  ) {
    return 'up-to-date';
  }

  const localChanged = hasLocalUnsyncedChanges(localState, config);
  const remoteChanged = hasRemoteChanges(remoteState, remoteGistUpdatedAt, config);

  if (localChanged && remoteChanged) {
    return 'conflict';
  }
  if (remoteChanged) {
    return 'pull';
  }
  if (localChanged) {
    return 'push';
  }
  return 'up-to-date';
}

function maxIsoTimestamp(...timestamps: Array<string | undefined>): string | undefined {
  let best: string | undefined;
  for (const ts of timestamps) {
    if (!ts) continue;
    if (!best || compareIsoTimestamps(ts, best) > 0) {
      best = ts;
    }
  }
  return best;
}

function mergeTimestampMaps(
  localMap?: Readonly<Record<string, string>>,
  remoteMap?: Readonly<Record<string, string>>,
): Record<string, string> | undefined {
  if (!localMap && !remoteMap) {
    return undefined;
  }
  const merged: Record<string, string> = {};
  if (localMap) {
    for (const [key, value] of Object.entries(localMap)) {
      merged[key] = value;
    }
  }
  if (remoteMap) {
    for (const [key, value] of Object.entries(remoteMap)) {
      const existing = merged[key];
      if (!existing || compareIsoTimestamps(value, existing) > 0) {
        merged[key] = value;
      }
    }
  }
  return Object.keys(merged).length > 0 ? merged : undefined;
}

function mergeTombstones(
  local?: SyncTombstones,
  remote?: SyncTombstones,
): SyncTombstones | undefined {
  if (!local && !remote) {
    return undefined;
  }
  const profiles = mergeTimestampMaps(local?.profiles, remote?.profiles);
  const tasks = mergeTimestampMaps(local?.tasks, remote?.tasks);
  const goals = mergeTimestampMaps(local?.goals, remote?.goals);
  const watchedServers = mergeTimestampMaps(local?.watchedServers, remote?.watchedServers);
  const taskPool = mergeTimestampMaps(local?.taskPool, remote?.taskPool);
  const customTemplates = mergeTimestampMaps(local?.customTemplates, remote?.customTemplates);
  const serverCalibrations = mergeTimestampMaps(
    local?.serverCalibrations,
    remote?.serverCalibrations,
  );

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

function isDeletedByTombstone(
  updatedAt: string | undefined,
  deletedAt: string | undefined,
): boolean {
  if (!deletedAt) {
    return false;
  }
  if (!updatedAt) {
    return true;
  }
  return compareIsoTimestamps(updatedAt, deletedAt) <= 0;
}

function mergeByIdAndUpdatedAt<T extends { id: string; updatedAt: string }>(
  localItems: readonly T[],
  remoteItems: readonly T[],
  sortFn?: (a: T, b: T) => number,
  tombstones?: Readonly<Record<string, string>>,
  keyPrefix = '',
): T[] {
  const byId = new Map<string, T>();
  for (const item of localItems) {
    byId.set(item.id, item);
  }
  for (const remoteItem of remoteItems) {
    const localItem = byId.get(remoteItem.id);
    if (!localItem) {
      byId.set(remoteItem.id, remoteItem);
      continue;
    }
    const cmp = compareIsoTimestamps(remoteItem.updatedAt, localItem.updatedAt);
    if (cmp > 0) {
      byId.set(remoteItem.id, remoteItem);
    }
  }
  const merged = [...byId.values()].filter((item) => {
    const deletedAt = tombstones?.[`${keyPrefix}${item.id}`];
    return !isDeletedByTombstone(item.updatedAt, deletedAt);
  });
  if (sortFn) {
    merged.sort(sortFn);
  }
  return merged;
}

interface LimitedTaskMergeContext {
  nowIso: string;
  currentGameDay: GameDay;
}

function isPostArchiveLimitedRestore(
  primary: LimitedTimeTask,
  secondary: LimitedTimeTask,
  ctx: LimitedTaskMergeContext,
): boolean {
  if (primary.archivedAt || primary.completedAt) {
    return false;
  }
  const secondaryPriorDayCompleted = Boolean(
    secondary.completedAt &&
      secondary.completedGameDay &&
      secondary.completedGameDay < ctx.currentGameDay,
  );
  if (!secondary.archivedAt && !secondaryPriorDayCompleted) {
    return false;
  }
  const restoreAnchorAt = secondary.archivedAt ?? secondary.completedAt;
  if (!restoreAnchorAt || compareIsoTimestamps(primary.updatedAt, restoreAnchorAt) <= 0) {
    return false;
  }
  if (primary.subtasks && primary.subtasks.length > 0) {
    return primary.subtasks.every((sub) => !sub.completed && sub.counterValue === 0);
  }
  return primary.counterValue === 0;
}

function mergeLimitedSubtaskProgress(
  sub: LimitedTimeSubtask,
  otherSub: LimitedTimeSubtask | undefined,
): LimitedTimeSubtask {
  if (sub.completionMode.type === 'counter') {
    const rawMax = Math.max(sub.counterValue, otherSub?.counterValue ?? 0);
    const counterValue = Math.min(Math.max(0, Math.floor(rawMax)), sub.completionMode.targetCount);
    return {
      ...sub,
      counterValue,
      completed: counterValue >= sub.completionMode.targetCount,
    };
  }
  return {
    ...sub,
    completed: Boolean(sub.completed || otherSub?.completed),
    counterValue: 0,
  };
}

function deriveCompletedStamp(
  localTask: LimitedTimeTask,
  remoteTask: LimitedTimeTask,
  ctx: LimitedTaskMergeContext,
): { completedAt: string; completedGameDay: GameDay } {
  const localCompletedAt = localTask.completedAt;
  const remoteCompletedAt = remoteTask.completedAt;

  if (localCompletedAt && remoteCompletedAt) {
    const cmp = compareIsoTimestamps(remoteCompletedAt, localCompletedAt);
    if (cmp > 0) {
      return {
        completedAt: remoteCompletedAt,
        completedGameDay:
          remoteTask.completedGameDay ?? localTask.completedGameDay ?? ctx.currentGameDay,
      };
    }
    if (cmp < 0) {
      return {
        completedAt: localCompletedAt,
        completedGameDay:
          localTask.completedGameDay ?? remoteTask.completedGameDay ?? ctx.currentGameDay,
      };
    }
    const maxGameDay =
      localTask.completedGameDay && remoteTask.completedGameDay
        ? localTask.completedGameDay >= remoteTask.completedGameDay
          ? localTask.completedGameDay
          : remoteTask.completedGameDay
        : (localTask.completedGameDay ?? remoteTask.completedGameDay ?? ctx.currentGameDay);
    return {
      completedAt: localCompletedAt,
      completedGameDay: maxGameDay,
    };
  }

  if (localCompletedAt) {
    return {
      completedAt: localCompletedAt,
      completedGameDay: localTask.completedGameDay ?? ctx.currentGameDay,
    };
  }
  if (remoteCompletedAt) {
    return {
      completedAt: remoteCompletedAt,
      completedGameDay: remoteTask.completedGameDay ?? ctx.currentGameDay,
    };
  }
  return {
    completedAt: ctx.nowIso,
    completedGameDay: ctx.currentGameDay,
  };
}

function mergeLimitedTaskLifecycle(
  localTask: LimitedTimeTask,
  remoteTask: LimitedTimeTask,
  ctx: LimitedTaskMergeContext,
): LimitedTimeTask {
  const cmp = compareIsoTimestamps(remoteTask.updatedAt, localTask.updatedAt);
  const primary = cmp > 0 ? remoteTask : localTask;
  const secondary = cmp > 0 ? localTask : remoteTask;

  // Preserve explicit post-archive restore on newer version without resurrecting pre-restore progress
  if (cmp !== 0 && isPostArchiveLimitedRestore(primary, secondary, ctx)) {
    return primary;
  }

  if (!primary.subtasks || primary.subtasks.length === 0) {
    if (cmp > 0) {
      return remoteTask;
    }
    if (
      cmp === 0 &&
      ((!localTask.completedAt && remoteTask.completedAt) ||
        remoteTask.counterValue > localTask.counterValue)
    ) {
      return remoteTask;
    }
    return localTask;
  }

  const secondaryById = new Map((secondary.subtasks ?? []).map((sub) => [sub.id, sub]));
  const mergedSubtasks = primary.subtasks.map((sub) =>
    mergeLimitedSubtaskProgress(sub, secondaryById.get(sub.id)),
  );
  const allCompleted = mergedSubtasks.every((sub) => sub.completed);

  let completedAt: string | undefined;
  let completedGameDay: GameDay | undefined;
  let archivedAt: string | undefined;
  let archiveReason: LimitedTaskArchiveReason | undefined;

  if (allCompleted) {
    const stamp = deriveCompletedStamp(localTask, remoteTask, ctx);
    completedAt = stamp.completedAt;
    completedGameDay = stamp.completedGameDay;

    if (primary.archivedAt) {
      archivedAt = primary.archivedAt;
      archiveReason = primary.archiveReason ?? 'completed';
    } else if (
      secondary.archivedAt &&
      secondary.archiveReason === 'completed' &&
      completedGameDay !== ctx.currentGameDay
    ) {
      archivedAt = secondary.archivedAt;
      archiveReason = 'completed';
    }
  } else {
    completedAt = undefined;
    completedGameDay = undefined;

    const deadlineMs = Date.parse(primary.deadlineAt);
    const isExpired = Number.isFinite(deadlineMs) && deadlineMs <= Date.parse(ctx.nowIso);
    if (primary.archivedAt && (primary.archiveReason === 'expired' || isExpired)) {
      archivedAt = primary.archivedAt;
      archiveReason = 'expired';
    }
  }

  const {
    completedAt: _oldCompletedAt,
    completedGameDay: _oldCompletedGameDay,
    archivedAt: _oldArchivedAt,
    archiveReason: _oldArchiveReason,
    ...restPrimary
  } = primary;

  return {
    ...restPrimary,
    subtasks: mergedSubtasks,
    counterValue: 0,
    ...(completedAt ? { completedAt } : {}),
    ...(completedGameDay ? { completedGameDay } : {}),
    ...(archivedAt ? { archivedAt } : {}),
    ...(archiveReason ? { archiveReason } : {}),
  };
}

function mergeTasks(
  profileId: string,
  localTasks: readonly ProfileTask[],
  remoteTasks: readonly ProfileTask[],
  taskTombstones?: Readonly<Record<string, string>>,
  limitedCtx?: LimitedTaskMergeContext,
): ProfileTask[] {
  const byId = new Map<string, ProfileTask>();
  for (const task of localTasks) {
    byId.set(task.id, task);
  }
  for (const remoteTask of remoteTasks) {
    const localTask = byId.get(remoteTask.id);
    if (!localTask) {
      byId.set(remoteTask.id, remoteTask);
      continue;
    }
    if (localTask.kind === 'limited' && remoteTask.kind === 'limited' && limitedCtx) {
      byId.set(remoteTask.id, mergeLimitedTaskLifecycle(localTask, remoteTask, limitedCtx));
      continue;
    }
    const cmp = compareIsoTimestamps(remoteTask.updatedAt, localTask.updatedAt);
    if (cmp > 0) {
      byId.set(remoteTask.id, remoteTask);
    } else if (
      cmp === 0 &&
      localTask.kind === 'limited' &&
      remoteTask.kind === 'limited'
    ) {
      // Tie-break limited tasks deterministically keeping higher progress / completion
      if (
        (!localTask.completedAt && remoteTask.completedAt) ||
        remoteTask.counterValue > localTask.counterValue
      ) {
        byId.set(remoteTask.id, remoteTask);
      }
    }
  }
  return [...byId.values()]
    .filter((task) => {
      const deletedAt = taskTombstones?.[`${profileId}:${task.id}`];
      return !isDeletedByTombstone(task.updatedAt, deletedAt);
    })
    .sort(
      (a, b) =>
        a.order - b.order ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.id.localeCompare(b.id),
    );
}

function mergeGoals(
  profileId: string,
  localGoals: readonly Goal[],
  remoteGoals: readonly Goal[],
  goalTombstones?: Readonly<Record<string, string>>,
): Goal[] {
  return mergeByIdAndUpdatedAt(
    localGoals,
    remoteGoals,
    (a, b) =>
      a.order - b.order ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
    goalTombstones,
    `${profileId}:`,
  );
}

function pruneDailyStateForTasks(
  dailyState: DailyState,
  survivingTasks: readonly ProfileTask[],
): DailyState {
  const validIds = new Set<string>();
  for (const task of survivingTasks) {
    validIds.add(task.id);
    if (task.kind === 'recurring' && task.subtasks) {
      for (const sub of task.subtasks) {
        validIds.add(sub.id);
      }
    }
  }
  const completedTaskIds: Record<string, boolean> = {};
  for (const [taskId, done] of Object.entries(dailyState.completedTaskIds)) {
    if (done && validIds.has(taskId)) {
      completedTaskIds[taskId] = true;
    }
  }
  const taskCounts: Record<string, number> = {};
  for (const [taskId, count] of Object.entries(dailyState.taskCounts)) {
    if (count > 0 && validIds.has(taskId)) {
      taskCounts[taskId] = count;
    }
  }
  return {
    gameDay: dailyState.gameDay,
    completedTaskIds,
    taskCounts,
  };
}

function mergeWatchedServersWithTombstones(
  profileId: string,
  localSpecs: readonly WatchedServerSpec[],
  remoteSpecs: readonly WatchedServerSpec[],
  localAddedAt: Readonly<Record<string, string>> | undefined,
  remoteAddedAt: Readonly<Record<string, string>> | undefined,
  watchedTombstones?: Readonly<Record<string, string>>,
): {
  watchedServers: WatchedServerSpec[];
  watchedServersAddedAt?: Record<string, string>;
} {
  const combinedAddedAt = mergeTimestampMaps(localAddedAt, remoteAddedAt);
  const combined = deduplicateWatchedServerSpecs([...localSpecs, ...remoteSpecs]);
  const kept: WatchedServerSpec[] = [];
  const keptAddedAt: Record<string, string> = {};

  for (const spec of combined) {
    const specKey = watchedServerSpecKey(spec);
    const deletedAt = watchedTombstones?.[`${profileId}:${specKey}`];
    const addedAt = combinedAddedAt?.[specKey];
    if (isDeletedByTombstone(addedAt, deletedAt)) {
      continue;
    }
    kept.push(spec);
    if (addedAt) {
      keptAddedAt[specKey] = addedAt;
    }
  }

  return {
    watchedServers: kept,
    ...(Object.keys(keptAddedAt).length > 0 ? { watchedServersAddedAt: keptAddedAt } : {}),
  };
}

function applyTombstonesToSingleProfile(
  profile: Profile,
  tombstones?: SyncTombstones,
): Profile {
  if (!tombstones) {
    return profile;
  }
  const tasks = mergeTasks(profile.id, profile.tasks, [], tombstones.tasks);
  const goals = mergeGoals(profile.id, profile.goals, [], tombstones.goals);
  const { watchedServers, watchedServersAddedAt } = mergeWatchedServersWithTombstones(
    profile.id,
    profile.watchedServers,
    [],
    profile.watchedServersAddedAt,
    undefined,
    tombstones.watchedServers,
  );
  const { watchedServersAddedAt: _oldAdded, ...rest } = profile;
  return {
    ...rest,
    watchedServers,
    ...(watchedServersAddedAt ? { watchedServersAddedAt } : {}),
    tasks,
    goals,
    dailyState: pruneDailyStateForTasks(profile.dailyState, tasks),
  };
}

function mergeDailyState(local: DailyState, remote: DailyState): DailyState {
  if (remote.gameDay > local.gameDay) {
    return {
      gameDay: remote.gameDay,
      completedTaskIds: { ...remote.completedTaskIds },
      taskCounts: { ...remote.taskCounts },
    };
  }
  if (local.gameDay > remote.gameDay) {
    return {
      gameDay: local.gameDay,
      completedTaskIds: { ...local.completedTaskIds },
      taskCounts: { ...local.taskCounts },
    };
  }

  const completedTaskIds: Record<string, boolean> = {
    ...local.completedTaskIds,
  };
  for (const [taskId, done] of Object.entries(remote.completedTaskIds)) {
    if (done) {
      completedTaskIds[taskId] = true;
    }
  }

  const taskCounts: Record<string, number> = { ...local.taskCounts };
  for (const [taskId, count] of Object.entries(remote.taskCounts)) {
    const prev = taskCounts[taskId] ?? 0;
    if (count > prev) {
      taskCounts[taskId] = count;
    }
  }

  return {
    gameDay: local.gameDay,
    completedTaskIds,
    taskCounts,
  };
}

function mergeHistory(
  localHistory: readonly DailyHistoryEntry[],
  remoteHistory: readonly DailyHistoryEntry[],
): DailyHistoryEntry[] {
  const byDay = new Map<string, DailyHistoryEntry>();
  for (const entry of localHistory) {
    byDay.set(entry.gameDay, entry);
  }
  for (const remoteEntry of remoteHistory) {
    const existing = byDay.get(remoteEntry.gameDay);
    if (!existing) {
      byDay.set(remoteEntry.gameDay, remoteEntry);
      continue;
    }
    const remoteBetter =
      remoteEntry.completed > existing.completed ||
      (remoteEntry.completed === existing.completed &&
        remoteEntry.percentage > existing.percentage) ||
      (remoteEntry.completed === existing.completed &&
        remoteEntry.percentage === existing.percentage &&
        remoteEntry.total > existing.total);
    if (remoteBetter) {
      byDay.set(remoteEntry.gameDay, remoteEntry);
    }
  }
  return [...byDay.values()]
    .sort((a, b) => a.gameDay.localeCompare(b.gameDay))
    .slice(-MAX_HISTORY_DAYS);
}

function mergePreferences(
  local: ProfilePreferences,
  remote: ProfilePreferences,
  remoteIsNewer: boolean,
): ProfilePreferences {
  const primary = remoteIsNewer ? remote : local;
  const secondary = remoteIsNewer ? local : remote;
  return {
    autoSinkCompleted: primary.autoSinkCompleted,
    collapsedPanels: {
      ...secondary.collapsedPanels,
      ...primary.collapsedPanels,
    },
  };
}

function mergeProfile(
  local: Profile,
  remote: Profile,
  limitedCtx: LimitedTaskMergeContext,
  tombstones?: SyncTombstones,
): Profile {
  const remoteIsNewer = compareIsoTimestamps(remote.updatedAt, local.updatedAt) > 0;
  const primary = remoteIsNewer ? remote : local;
  const tasks = mergeTasks(
    local.id,
    local.tasks,
    remote.tasks,
    tombstones?.tasks,
    limitedCtx,
  );
  const goals = mergeGoals(local.id, local.goals, remote.goals, tombstones?.goals);
  const { watchedServers, watchedServersAddedAt } = mergeWatchedServersWithTombstones(
    local.id,
    local.watchedServers,
    remote.watchedServers,
    local.watchedServersAddedAt,
    remote.watchedServersAddedAt,
    tombstones?.watchedServers,
  );
  const mergedDailyState = pruneDailyStateForTasks(
    mergeDailyState(local.dailyState, remote.dailyState),
    tasks,
  );

  return {
    id: local.id,
    name: primary.name,
    homeServerId: primary.homeServerId ?? (remoteIsNewer ? local.homeServerId : remote.homeServerId),
    watchedServers,
    ...(watchedServersAddedAt ? { watchedServersAddedAt } : {}),
    avatar: primary.avatar,
    preferences: mergePreferences(local.preferences, remote.preferences, remoteIsNewer),
    tasks,
    goals,
    dailyState: mergedDailyState,
    history: mergeHistory(local.history, remote.history),
    updatedAt: maxIsoTimestamp(local.updatedAt, remote.updatedAt, limitedCtx.nowIso) ?? limitedCtx.nowIso,
  };
}

function applyCalibrationTombstoneToServerRecord(
  record: ScopedServerRecord,
  calibrationTombstones?: Readonly<Record<string, string>>,
): ScopedServerRecord | null {
  const deletedAt = calibrationTombstones?.[String(record.serverId)];
  if (
    !record.manualCalibration ||
    !isDeletedByTombstone(record.manualCalibration.updatedAt, deletedAt)
  ) {
    return record;
  }
  if (!record.createdAt && !record.biWeeklyCalibration) {
    return null;
  }
  const { manualCalibration: _removed, ...rest } = record;
  return {
    ...rest,
    updatedAt: maxIsoTimestamp(record.updatedAt, deletedAt) ?? record.updatedAt,
  };
}

function mergeScopedServerRecord(
  local: ScopedServerRecord,
  remote: ScopedServerRecord,
): ScopedServerRecord {
  const remoteSyncNewer =
    Boolean(remote.createdAt) &&
    (!local.createdAt ||
      compareIsoTimestamps(remote.syncedAt ?? remote.updatedAt, local.syncedAt ?? local.updatedAt) >
        0);

  const createdAt = remoteSyncNewer
    ? remote.createdAt
    : (local.createdAt ?? remote.createdAt);
  const seasonStarts = remoteSyncNewer
    ? (remote.seasonStarts ?? local.seasonStarts)
    : (local.seasonStarts ?? remote.seasonStarts);
  const syncedAt = maxIsoTimestamp(local.syncedAt, remote.syncedAt);

  let manualCalibration = local.manualCalibration;
  if (local.manualCalibration && remote.manualCalibration) {
    manualCalibration =
      compareIsoTimestamps(
        remote.manualCalibration.updatedAt,
        local.manualCalibration.updatedAt,
      ) > 0
        ? remote.manualCalibration
        : local.manualCalibration;
  } else {
    manualCalibration = local.manualCalibration ?? remote.manualCalibration;
  }

  let biWeeklyCalibration = local.biWeeklyCalibration;
  if (local.biWeeklyCalibration && remote.biWeeklyCalibration) {
    biWeeklyCalibration =
      compareIsoTimestamps(
        remote.biWeeklyCalibration.updatedAt,
        local.biWeeklyCalibration.updatedAt,
      ) > 0
        ? remote.biWeeklyCalibration
        : local.biWeeklyCalibration;
  } else {
    biWeeklyCalibration = local.biWeeklyCalibration ?? remote.biWeeklyCalibration;
  }

  const source: 'cpt-hedge' | 'manual' =
    createdAt && syncedAt ? 'cpt-hedge' : 'manual';

  return {
    serverId: local.serverId,
    ...(createdAt ? { createdAt } : {}),
    ...(seasonStarts ? { seasonStarts } : {}),
    ...(syncedAt ? { syncedAt } : {}),
    source,
    ...(manualCalibration ? { manualCalibration } : {}),
    ...(biWeeklyCalibration ? { biWeeklyCalibration } : {}),
    updatedAt: maxIsoTimestamp(local.updatedAt, remote.updatedAt) ?? local.updatedAt,
  };
}

function mergeScopedServers(
  local: Record<string, ScopedServerRecord>,
  remote: Record<string, ScopedServerRecord>,
  calibrationTombstones?: Readonly<Record<string, string>>,
): Record<string, ScopedServerRecord> {
  const keys = [...new Set([...Object.keys(local), ...Object.keys(remote)])].sort(
    (a, b) => Number(a) - Number(b) || a.localeCompare(b),
  );
  const merged: Record<string, ScopedServerRecord> = {};
  for (const key of keys) {
    const localRec = local[key];
    const remoteRec = remote[key];
    const candidate =
      localRec && remoteRec
        ? mergeScopedServerRecord(localRec, remoteRec)
        : (localRec ?? remoteRec);
    if (!candidate) {
      continue;
    }
    const filtered = applyCalibrationTombstoneToServerRecord(
      candidate,
      calibrationTombstones,
    );
    if (filtered) {
      merged[key] = filtered;
    }
  }
  return merged;
}

function deduplicateTaskPoolBySignature(items: readonly TaskPoolItem[]): TaskPoolItem[] {
  const bySignature = new Map<string, TaskPoolItem>();
  for (const item of items) {
    const sig = getTaskPoolSignature(item);
    const existing = bySignature.get(sig);
    if (!existing) {
      bySignature.set(sig, item);
      continue;
    }
    const updatedCmp = compareIsoTimestamps(item.updatedAt, existing.updatedAt);
    if (updatedCmp > 0) {
      bySignature.set(sig, item);
    } else if (updatedCmp === 0) {
      const createdCmp = compareIsoTimestamps(item.createdAt, existing.createdAt);
      if (createdCmp > 0 || (createdCmp === 0 && item.id.localeCompare(existing.id) < 0)) {
        bySignature.set(sig, item);
      }
    }
  }
  return [...bySignature.values()].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

/**
 * Deterministically merges two diverged AppStates across all entities
 * (Profiles, tasks, goals, watchedServers, dailyState, 7-day history,
 * taskPool, customTemplates, scopedServers, settings, and lightweight tombstones)
 * preserving deletions while letting strictly newer re-edits win.
 */
export function safeMergeAppStates(
  local: AppState,
  remote: AppState,
  now: Date,
): AppState {
  const nowIso = now.toISOString();
  const remoteRootNewer = compareIsoTimestamps(remote.updatedAt, local.updatedAt) > 0;
  const baseSettings = remoteRootNewer ? { ...remote.settings } : { ...local.settings };
  let mergedDefaultBiWeekly = local.settings.biWeeklyCalibration;
  if (local.settings.biWeeklyCalibration && remote.settings.biWeeklyCalibration) {
    mergedDefaultBiWeekly =
      compareIsoTimestamps(
        remote.settings.biWeeklyCalibration.updatedAt,
        local.settings.biWeeklyCalibration.updatedAt,
      ) > 0
        ? remote.settings.biWeeklyCalibration
        : local.settings.biWeeklyCalibration;
  } else {
    mergedDefaultBiWeekly =
      local.settings.biWeeklyCalibration ?? remote.settings.biWeeklyCalibration;
  }
  const settings = mergedDefaultBiWeekly
    ? { ...baseSettings, biWeeklyCalibration: mergedDefaultBiWeekly }
    : baseSettings;
  const currentGameDay = getGameDaySnapshot(now, {
    resetOffsetMinutes: settings.resetOffsetMinutes,
  }).gameDay;
  const limitedCtx: LimitedTaskMergeContext = { nowIso, currentGameDay };
  const mergedTombstones = mergeTombstones(local.tombstones, remote.tombstones);

  // Merge profiles by ID (preserving local ordering first, then remote-only sorted by id)
  const localProfileMap = new Map(local.profiles.map((p) => [p.id, p]));
  const remoteProfileMap = new Map(remote.profiles.map((p) => [p.id, p]));
  const candidateProfiles: Profile[] = [];

  for (const localProfile of local.profiles) {
    const remoteProfile = remoteProfileMap.get(localProfile.id);
    if (remoteProfile) {
      candidateProfiles.push(
        mergeProfile(localProfile, remoteProfile, limitedCtx, mergedTombstones),
      );
    } else {
      candidateProfiles.push(
        applyTombstonesToSingleProfile(localProfile, mergedTombstones),
      );
    }
  }
  const remoteOnlyProfiles = remote.profiles
    .filter((p) => !localProfileMap.has(p.id))
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((p) => applyTombstonesToSingleProfile(p, mergedTombstones));
  candidateProfiles.push(...remoteOnlyProfiles);

  const survivingProfiles = candidateProfiles.filter((profile) => {
    const deletedAt = mergedTombstones?.profiles?.[profile.id];
    return !isDeletedByTombstone(profile.updatedAt, deletedAt);
  });

  // Safety invariant: always keep at least one Profile even if two devices concurrently deleted each other's sole alternate
  const mergedProfiles =
    survivingProfiles.length > 0
      ? survivingProfiles
      : [
          candidateProfiles
            .slice()
            .sort(
              (a, b) =>
                compareIsoTimestamps(b.updatedAt, a.updatedAt) ||
                a.id.localeCompare(b.id),
            )[0],
        ];

  const mergedTaskPool: TaskPoolItem[] = deduplicateTaskPoolBySignature(
    mergeByIdAndUpdatedAt(
      local.taskPool,
      remote.taskPool,
      (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
      mergedTombstones?.taskPool,
    ),
  );

  const mergedCustomTemplates: CustomTemplate[] = mergeByIdAndUpdatedAt(
    local.customTemplates,
    remote.customTemplates,
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    mergedTombstones?.customTemplates,
  );

  const mergedScopedServers = mergeScopedServers(
    local.scopedServers,
    remote.scopedServers,
    mergedTombstones?.serverCalibrations,
  );

  const activeProfileId = mergedProfiles.some((p) => p.id === local.activeProfileId)
    ? local.activeProfileId
    : mergedProfiles.some((p) => p.id === remote.activeProfileId)
      ? remote.activeProfileId
      : mergedProfiles[0].id;

  const lastServerSyncAt = maxIsoTimestamp(
    local.lastServerSyncAt,
    remote.lastServerSyncAt,
  );
  const mergedUpdatedAt =
    maxIsoTimestamp(local.updatedAt, remote.updatedAt, nowIso) ?? nowIso;

  const merged: AppState = {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: mergedUpdatedAt,
    activeProfileId,
    settings,
    profiles: mergedProfiles,
    taskPool: mergedTaskPool,
    customTemplates: mergedCustomTemplates,
    scopedServers: mergedScopedServers,
    ...(lastServerSyncAt ? { lastServerSyncAt } : {}),
    ...(mergedTombstones ? { tombstones: mergedTombstones } : {}),
  };

  return reconcileGameDay(merged, now);
}

export interface SyncStateSummary {
  updatedAt: string;
  profileCount: number;
  taskCount: number;
  goalCount: number;
  taskPoolCount: number;
  customTemplateCount: number;
  scopedServerCount: number;
}

export function summarizeAppStateForSync(state: AppState): SyncStateSummary {
  let taskCount = 0;
  let goalCount = 0;
  for (const profile of state.profiles) {
    taskCount += profile.tasks.length;
    goalCount += profile.goals.length;
  }
  return {
    updatedAt: state.updatedAt,
    profileCount: state.profiles.length,
    taskCount,
    goalCount,
    taskPoolCount: state.taskPool.length,
    customTemplateCount: state.customTemplates.length,
    scopedServerCount: Object.keys(state.scopedServers).length,
  };
}

export interface SyncConflictInfo {
  gistId: string;
  localState: AppState;
  remoteState: AppState;
  remoteGistUpdatedAt: string;
  lastSyncedRemoteUpdatedAt?: string;
}

export type SyncStatus =
  | 'idle'
  | 'synced'
  | 'syncing'
  | 'offline'
  | 'conflict'
  | 'error';

export type GistSyncMode = 'auto' | 'pull' | 'overwrite' | 'merge';

export interface PerformGistSyncOptions {
  mode?: GistSyncMode;
  /** Optional already-fetched remote state when resolving an active conflict */
  knownRemoteState?: AppState;
  knownRemoteGistUpdatedAt?: string;
}

export type GistSyncResult =
  | {
      kind: 'pushed';
      createdNewGist: boolean;
      nextConfig: GistSyncConfig;
      remoteUpdatedAt: string;
    }
  | {
      kind: 'pulled';
      state: AppState;
      nextConfig: GistSyncConfig;
      remoteUpdatedAt: string;
    }
  | {
      kind: 'merged';
      state: AppState;
      nextConfig: GistSyncConfig;
      remoteUpdatedAt: string;
    }
  | {
      kind: 'up-to-date';
      nextConfig: GistSyncConfig;
      remoteUpdatedAt: string;
    }
  | {
      kind: 'conflict';
      conflict: SyncConflictInfo;
    }
  | {
      kind: 'offline';
      error: string;
    }
  | {
      kind: 'error';
      error: string;
    };

export const GIST_DESCRIPTION = 'Last War Todo — Synced State (Secret)';

class GistApiError extends Error {
  readonly status?: number;
  readonly isNetworkError: boolean;

  constructor(message: string, options: { status?: number; isNetworkError?: boolean } = {}) {
    super(message);
    this.name = 'GistApiError';
    this.status = options.status;
    this.isNetworkError = Boolean(options.isNetworkError);
  }
}

function buildGistHeaders(token: string, includeJsonContentType = false): Record<string, string> {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(includeJsonContentType ? { 'Content-Type': 'application/json' } : {}),
  };
}

function classifyHttpError(status: number, actionLabel: string): GistApiError {
  if (status === 401 || status === 403) {
    return new GistApiError(
      `${actionLabel}失败 (HTTP ${status})：GitHub Token 无效、已过期或缺少 gist 权限。`,
      { status },
    );
  }
  if (status === 404) {
    return new GistApiError(
      `${actionLabel}失败 (HTTP 404)：找不到指定的 Gist ID，请核对 ID 或留空以自动新建 Secret Gist。`,
      { status },
    );
  }
  if (status === 422) {
    return new GistApiError(
      `${actionLabel}失败 (HTTP 422)：Gist 请求内容被 GitHub 拒绝，请稍后重试。`,
      { status },
    );
  }
  return new GistApiError(
    `${actionLabel}失败 (HTTP ${status})：GitHub Gist 服务暂时不可用，请稍后重试。`,
    { status },
  );
}

interface RawGistFile {
  content?: string;
  truncated?: boolean;
  raw_url?: string;
}

interface RawGistResponse {
  id?: string;
  updated_at?: string;
  files?: Record<string, RawGistFile>;
}

async function createSecretGist(
  fetchFn: FetchFn,
  token: string,
  state: AppState,
): Promise<{ gistId: string; remoteUpdatedAt: string }> {
  let response: Response;
  try {
    response = await fetchFn(GIST_API_BASE, {
      method: 'POST',
      headers: buildGistHeaders(token, true),
      body: JSON.stringify({
        description: GIST_DESCRIPTION,
        public: false,
        files: {
          [GIST_SYNC_FILENAME]: {
            content: serializeSyncedState(state),
          },
        },
      }),
    });
  } catch {
    throw new GistApiError('当前处于离线状态或无法连接 GitHub API，本地改动已保存。', {
      isNetworkError: true,
    });
  }

  if (!response.ok) {
    throw classifyHttpError(response.status, '创建 Secret Gist');
  }

  const data = (await response.json()) as RawGistResponse;
  if (!data.id || !data.updated_at) {
    throw new GistApiError('创建 Secret Gist 返回格式异常，缺少 Gist ID 或更新时间。');
  }
  return {
    gistId: data.id,
    remoteUpdatedAt: data.updated_at,
  };
}

async function fetchRemoteGist(
  fetchFn: FetchFn,
  token: string,
  gistId: string,
  now: Date,
): Promise<{
  gistId: string;
  remoteUpdatedAt: string;
  remoteState: AppState | null;
}> {
  let response: Response;
  try {
    response = await fetchFn(`${GIST_API_BASE}/${encodeURIComponent(gistId)}`, {
      method: 'GET',
      headers: buildGistHeaders(token, false),
    });
  } catch {
    throw new GistApiError('当前处于离线状态或无法连接 GitHub API，本地改动已保存。', {
      isNetworkError: true,
    });
  }

  if (!response.ok) {
    throw classifyHttpError(response.status, '读取云端 Gist');
  }

  const data = (await response.json()) as RawGistResponse;
  const remoteUpdatedAt = data.updated_at ?? now.toISOString();
  const file = data.files?.[GIST_SYNC_FILENAME];

  if (!file) {
    return {
      gistId: data.id ?? gistId,
      remoteUpdatedAt,
      remoteState: null,
    };
  }

  let content = file.content ?? '';
  if (file.truncated && file.raw_url) {
    let rawResp: Response;
    try {
      rawResp = await fetchFn(file.raw_url, {
        method: 'GET',
      });
    } catch {
      throw new GistApiError('读取完整云端 Gist 内容失败，请检查网络连接。', {
        isNetworkError: true,
      });
    }
    if (!rawResp.ok) {
      throw classifyHttpError(rawResp.status, '读取完整云端 Gist');
    }
    content = await rawResp.text();
  }

  if (!content.trim()) {
    return {
      gistId: data.id ?? gistId,
      remoteUpdatedAt,
      remoteState: null,
    };
  }

  const parsed = parseSyncedStateJson(content, now, { reconcile: false });
  if (!parsed.ok) {
    throw new GistApiError(`云端 Gist 数据解析失败：${parsed.error}`);
  }

  return {
    gistId: data.id ?? gistId,
    remoteUpdatedAt,
    remoteState: parsed.state,
  };
}

async function updateRemoteGist(
  fetchFn: FetchFn,
  token: string,
  gistId: string,
  state: AppState,
): Promise<{ gistId: string; remoteUpdatedAt: string }> {
  let response: Response;
  try {
    response = await fetchFn(`${GIST_API_BASE}/${encodeURIComponent(gistId)}`, {
      method: 'PATCH',
      headers: buildGistHeaders(token, true),
      body: JSON.stringify({
        files: {
          [GIST_SYNC_FILENAME]: {
            content: serializeSyncedState(state),
          },
        },
      }),
    });
  } catch {
    throw new GistApiError('当前处于离线状态或无法连接 GitHub API，本地改动已保存。', {
      isNetworkError: true,
    });
  }

  if (!response.ok) {
    throw classifyHttpError(response.status, '推送云端 Gist');
  }

  const data = (await response.json()) as RawGistResponse;
  if (!data.updated_at) {
    throw new GistApiError('推送云端 Gist 返回格式异常，缺少更新时间。');
  }
  return {
    gistId: data.id ?? gistId,
    remoteUpdatedAt: data.updated_at,
  };
}

export async function performGistSync(
  fetchFn: FetchFn,
  localState: AppState,
  config: GistSyncConfig,
  now: Date,
  options: PerformGistSyncOptions = {},
): Promise<GistSyncResult> {
  const token = config.token.trim();
  const gistId = config.gistId.trim();
  const mode: GistSyncMode = options.mode ?? 'auto';

  if (!token) {
    return {
      kind: 'error',
      error: '请先填写具有 gist 权限的 GitHub Personal Access Token。',
    };
  }

  try {
    // No Gist ID configured yet -> auto-create a Secret Gist
    if (!gistId) {
      const created = await createSecretGist(fetchFn, token, localState);
      return {
        kind: 'pushed',
        createdNewGist: true,
        remoteUpdatedAt: created.remoteUpdatedAt,
        nextConfig: {
          ...config,
          token,
          gistId: created.gistId,
          lastSyncedRemoteUpdatedAt: created.remoteUpdatedAt,
          lastSyncedStateUpdatedAt: localState.updatedAt,
        },
      };
    }

    // Explicit Overwrite Remote: skip conflict check and force PATCH
    if (mode === 'overwrite') {
      const updated = await updateRemoteGist(fetchFn, token, gistId, localState);
      return {
        kind: 'pushed',
        createdNewGist: false,
        remoteUpdatedAt: updated.remoteUpdatedAt,
        nextConfig: {
          ...config,
          token,
          gistId: updated.gistId,
          lastSyncedRemoteUpdatedAt: updated.remoteUpdatedAt,
          lastSyncedStateUpdatedAt: localState.updatedAt,
        },
      };
    }

    // Fetch latest remote Gist (or use provided snapshot for conflict resolution)
    const remote =
      options.knownRemoteState && options.knownRemoteGistUpdatedAt
        ? {
            gistId,
            remoteUpdatedAt: options.knownRemoteGistUpdatedAt,
            remoteState: options.knownRemoteState,
          }
        : await fetchRemoteGist(fetchFn, token, gistId, now);

    // Explicit Pull Remote
    if (mode === 'pull') {
      if (!remote.remoteState) {
        return {
          kind: 'error',
          error: '云端 Gist 中尚未包含可拉取的同步数据。',
        };
      }
      const reconciledRemote = reconcileGameDay(remote.remoteState, now);
      return {
        kind: 'pulled',
        state: reconciledRemote,
        remoteUpdatedAt: remote.remoteUpdatedAt,
        nextConfig: {
          ...config,
          token,
          gistId: remote.gistId,
          lastSyncedRemoteUpdatedAt: remote.remoteUpdatedAt,
          lastSyncedStateUpdatedAt: reconciledRemote.updatedAt,
        },
      };
    }

    // Explicit Safe Merge
    if (mode === 'merge') {
      const mergedState = remote.remoteState
        ? safeMergeAppStates(localState, remote.remoteState, now)
        : localState;
      const updated = await updateRemoteGist(fetchFn, token, remote.gistId, mergedState);
      return {
        kind: 'merged',
        state: mergedState,
        remoteUpdatedAt: updated.remoteUpdatedAt,
        nextConfig: {
          ...config,
          token,
          gistId: updated.gistId,
          lastSyncedRemoteUpdatedAt: updated.remoteUpdatedAt,
          lastSyncedStateUpdatedAt: mergedState.updatedAt,
        },
      };
    }

    // Auto mode: evaluate conflict / pull / push / up-to-date
    const decision = evaluateSyncDecision({
      localState,
      remoteState: remote.remoteState,
      remoteGistUpdatedAt: remote.remoteUpdatedAt,
      config,
    });

    if (decision === 'conflict' && remote.remoteState) {
      return {
        kind: 'conflict',
        conflict: {
          gistId: remote.gistId,
          localState,
          remoteState: remote.remoteState,
          remoteGistUpdatedAt: remote.remoteUpdatedAt,
          lastSyncedRemoteUpdatedAt: config.lastSyncedRemoteUpdatedAt,
        },
      };
    }

    if (decision === 'pull' && remote.remoteState) {
      const reconciledRemote = reconcileGameDay(remote.remoteState, now);
      return {
        kind: 'pulled',
        state: reconciledRemote,
        remoteUpdatedAt: remote.remoteUpdatedAt,
        nextConfig: {
          ...config,
          token,
          gistId: remote.gistId,
          lastSyncedRemoteUpdatedAt: remote.remoteUpdatedAt,
          lastSyncedStateUpdatedAt: reconciledRemote.updatedAt,
        },
      };
    }

    if (decision === 'push') {
      const updated = await updateRemoteGist(fetchFn, token, remote.gistId, localState);
      return {
        kind: 'pushed',
        createdNewGist: false,
        remoteUpdatedAt: updated.remoteUpdatedAt,
        nextConfig: {
          ...config,
          token,
          gistId: updated.gistId,
          lastSyncedRemoteUpdatedAt: updated.remoteUpdatedAt,
          lastSyncedStateUpdatedAt: localState.updatedAt,
        },
      };
    }

    // up-to-date
    return {
      kind: 'up-to-date',
      remoteUpdatedAt: remote.remoteUpdatedAt,
      nextConfig: {
        ...config,
        token,
        gistId: remote.gistId,
        lastSyncedRemoteUpdatedAt: remote.remoteUpdatedAt,
        lastSyncedStateUpdatedAt: localState.updatedAt,
      },
    };
  } catch (err) {
    if (err instanceof GistApiError) {
      return err.isNetworkError
        ? { kind: 'offline', error: err.message }
        : { kind: 'error', error: err.message };
    }
    return {
      kind: 'error',
      error: '同步过程发生未知错误，请稍后重试。',
    };
  }
}

export type ServerExchangePublishResult =
  | {
      ok: true;
      payload: ServerExchangePayload;
      targetCount: number;
      remoteUpdatedAt: string;
      requestedAt: string;
    }
  | {
      ok: false;
      errorCode: 'no_target_servers' | 'missing_gist_config' | 'network_error';
      message: string;
    };

async function readGistFileContent(
  fetchFn: FetchFn,
  file: RawGistFile | undefined,
): Promise<string | null> {
  if (!file) {
    return null;
  }
  if (file.truncated && file.raw_url) {
    const rawResp = await fetchFn(file.raw_url, { method: 'GET' });
    if (!rawResp.ok) {
      throw classifyHttpError(rawResp.status, '读取服务器交换文件');
    }
    return rawResp.text();
  }
  return file.content ?? '';
}

export async function publishServerExchangeRequestToGist(
  fetchFn: FetchFn,
  config: GistSyncConfig,
  targetServerIds: readonly number[],
  now: Date,
): Promise<ServerExchangePublishResult> {
  const uniqueTargets = [...new Set(targetServerIds)].sort((a, b) => a - b);
  if (uniqueTargets.length === 0) {
    return {
      ok: false,
      errorCode: 'no_target_servers',
      message: '请先为角色设置所在 Server 或添加至少一个 Watched Server，再发布待查清单。',
    };
  }

  const token = config.token.trim();
  const gistId = config.gistId.trim();
  if (!token || !gistId) {
    return {
      ok: false,
      errorCode: 'missing_gist_config',
      message:
        '请先在右上角「云同步」中配置 GitHub PAT 并完成一次 Secret Gist 连接，再使用 GitHub 交换文件同步（或使用下方本地 JSON 导出/导入）。',
    };
  }

  try {
    // Read existing exchange file first so already-fetched server entries are preserved
    let existingExchange: ServerExchangePayload | null = null;
    const getResp = await fetchFn(
      `${GIST_API_BASE}/${encodeURIComponent(gistId)}`,
      {
        method: 'GET',
        headers: buildGistHeaders(token, false),
      },
    );
    if (!getResp.ok) {
      throw classifyHttpError(getResp.status, '读取云端 Gist');
    }
    const getData = (await getResp.json()) as RawGistResponse;
    const existingRaw = await readGistFileContent(
      fetchFn,
      getData.files?.[SERVER_EXCHANGE_FILENAME],
    );
    if (existingRaw && existingRaw.trim()) {
      existingExchange = parseRawServerExchangeDocument(existingRaw);
    }

    const payload = buildServerExchangeRequestPayload(
      uniqueTargets,
      now,
      existingExchange,
    );

    const patchResp = await fetchFn(
      `${GIST_API_BASE}/${encodeURIComponent(gistId)}`,
      {
        method: 'PATCH',
        headers: buildGistHeaders(token, true),
        body: JSON.stringify({
          files: {
            [SERVER_EXCHANGE_FILENAME]: {
              content: JSON.stringify(payload, null, 2),
            },
          },
        }),
      },
    );
    if (!patchResp.ok) {
      throw classifyHttpError(patchResp.status, '写入服务器查询清单到 Gist');
    }
    const patchData = (await patchResp.json()) as RawGistResponse;
    const remoteUpdatedAt = patchData.updated_at ?? now.toISOString();

    return {
      ok: true,
      payload,
      targetCount: uniqueTargets.length,
      remoteUpdatedAt,
      requestedAt: payload.requestedAt ?? now.toISOString(),
    };
  } catch (err) {
    if (err instanceof GistApiError) {
      return {
        ok: false,
        errorCode: 'network_error',
        message: err.message,
      };
    }
    return {
      ok: false,
      errorCode: 'network_error',
      message: '写入服务器查询清单到 GitHub Gist 失败，请检查网络连接后重试。',
    };
  }
}

export async function pullServerExchangeFromGist(
  fetchFn: FetchFn,
  config: GistSyncConfig,
  targetServerIds: readonly number[],
  now: Date,
): Promise<ScopedServerSyncResult> {
  const uniqueTargets = [...new Set(targetServerIds)].sort((a, b) => a - b);
  if (uniqueTargets.length === 0) {
    return {
      ok: false,
      errorCode: 'no_target_servers',
      message: '请先为角色设置所在 Server 或添加至少一个 Watched Server，再同步服务器数据。',
    };
  }

  const token = config.token.trim();
  const gistId = config.gistId.trim();
  if (!token || !gistId) {
    return {
      ok: false,
      errorCode: 'missing_gist_config',
      message:
        '请先在右上角「云同步」中配置 GitHub PAT 与 Secret Gist，再从 GitHub 读取服务器同步结果（或使用本地 JSON 导入）。',
    };
  }

  try {
    const response = await fetchFn(
      `${GIST_API_BASE}/${encodeURIComponent(gistId)}`,
      {
        method: 'GET',
        headers: buildGistHeaders(token, false),
      },
    );
    if (!response.ok) {
      throw classifyHttpError(response.status, '读取云端 Gist');
    }
    const data = (await response.json()) as RawGistResponse;
    const rawContent = await readGistFileContent(
      fetchFn,
      data.files?.[SERVER_EXCHANGE_FILENAME],
    );
    if (rawContent === null || !rawContent.trim()) {
      return {
        ok: false,
        errorCode: 'missing_exchange_file',
        message: `云端 Gist 中尚未找到 ${SERVER_EXCHANGE_FILENAME}，请先点击「写入待查清单到 GitHub」，再在本地运行 Skill 抓取后回来读取。`,
      };
    }
    return parseServerExchangePayload(
      rawContent,
      uniqueTargets,
      now,
      'gist-exchange',
    );
  } catch (err) {
    if (err instanceof GistApiError) {
      return {
        ok: false,
        errorCode: 'network_error',
        message: err.message,
      };
    }
    return {
      ok: false,
      errorCode: 'network_error',
      message: '读取 GitHub Gist 服务器交换文件失败，请检查网络后重试或使用手动校准。',
    };
  }
}
