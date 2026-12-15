import { BarChart3, Flag, Radar } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AddTaskModal } from './components/AddTaskModal';
import { AppModal } from './components/AppModal';
import { DailyChecklist } from './components/DailyChecklist';
import { DailyProgressBar } from './components/DailyProgressBar';
import { GoalsPanel } from './components/GoalsPanel';
import { Header, type TopModalKind } from './components/Header';
import {
  type MobileClockMode,
  cycleMobileClockMode,
  loadMobileClockMode,
  saveMobileClockMode,
} from './components/mobileClock';
import { LimitedTimeTaskModal } from './components/LimitedTimeTaskModal';
import { ProfileModal, type ProfileModalMode } from './components/ProfileModal';
import { RecurringTaskModal } from './components/RecurringTaskModal';
import { ServerIntelligencePanel } from './components/ServerIntelligencePanel';
import { SettingsModal } from './components/SettingsModal';
import { SevenDayHistoryCard } from './components/SevenDayHistoryCard';
import { SyncBackupModal } from './components/SyncBackupModal';
import { SyncConflictModal } from './components/SyncConflictModal';
import { TaskPoolModal } from './components/TaskPoolModal';
import {
  TemplateImportModal,
  type TemplateImportTab,
} from './components/TemplateImportModal';
import { compressAvatarFileInBrowser } from './domain/avatar';
import { partitionProfileGoals } from './domain/goals';
import { getGameDaySnapshot } from './domain/schedule';
import {
  collectAllScopedServerIds,
  evaluateServerSnapshot,
  evaluateWatchedServersRadar,
  parseServerExchangePayload,
  type ScopedServerSyncResult,
} from './domain/serverIntelligence';
import {
  type GistSyncConfig,
  type GistSyncMode,
  type ServerExchangePublishResult,
  type SyncConflictInfo,
  type SyncStatus,
  clearSyncConfig,
  createDefaultSyncConfig,
  hasSyncCredentials,
  loadSyncConfig,
  parseImportedBackup,
  performGistSync,
  publishServerExchangeRequestToGist,
  pullServerExchangeFromGist,
  safeMergeAppStates,
  saveSyncConfig,
  summarizeAppStateForSync,
} from './domain/sync';
import {
  addGoal,
  addLimitedTimeTask,
  addRecurringTask,
  addWatchedServers,
  adjustCounterTask,
  adjustSubtaskCounter,
  applyScopedServerSync,
  calculateDailyProgress,
  calculateHistorySummary,
  clearServerManualCalibration,
  completeAllCounterTask,
  createProfile,
  deleteCustomTemplate,
  deleteGoal,
  deleteProfile,
  deleteTask,
  deleteTaskPoolItem,
  flipBiWeeklyEventSchedule,
  getAbsorbableFlatTasks,
  getActiveProfile,
  getTaskCounterValue,
  importCustomTemplateToActiveProfile,
  importFromTaskPoolToActiveProfile,
  importPresetsToActiveProfile,
  isTaskCompleted,
  loadState,
  purgeAllArchivedLimitedTasks,
  purgeArchivedLimitedTask,
  reconcileGameDay,
  removeWatchedServer,
  reorderProfileTask,
  restoreLimitedTimeTask,
  saveProfileAsCustomTemplate,
  saveState,
  setServerManualCalibration,
  switchActiveProfile,
  toggleGoalCompleted,
  toggleSubtaskCompletion,
  toggleTaskCompletion,
  toggleTaskPaused,
  updateGoal,
  updateGoalProgress,
  updateLimitedTimeTask,
  updateProfile,
  updateProfilePreferences,
  updateRecurringTask,
  updateSettings,
  updateTaskPoolItem,
} from './domain/store';
import type {
  AppState,
  DailyState,
  LimitedTimeTask,
  ProfileTask,
  RecurringTask,
} from './domain/types';
import type { AbsorbableTaskOption } from './components/SubtaskEditorSection';
import type { AppEnvironment, Clock } from './env/types';

function toAbsorbableTaskOption(
  task: ProfileTask,
  dailyState: DailyState,
): AbsorbableTaskOption {
  const completed = isTaskCompleted(task, dailyState);
  const counterValue = getTaskCounterValue(task, dailyState);
  const progressLabel =
    task.completionMode.type === 'counter'
      ? `${counterValue}/${task.completionMode.targetCount}`
      : completed
        ? '已完成'
        : '未完成';
  return {
    id: task.id,
    title: task.title,
    notes: task.notes,
    completionMode: task.completionMode,
    progressLabel,
  };
}

function useLiveNow(clock: Clock): Date {
  const [now, setNow] = useState<Date>(() => clock.now());

  useEffect(() => {
    setNow(clock.now());
    if (!clock.subscribe) {
      return;
    }
    return clock.subscribe(() => {
      setNow(clock.now());
    });
  }, [clock]);

  return now;
}

export interface AppProps {
  env: AppEnvironment;
  onLockAccessGate?: () => void;
}

export function App({ env, onLockAccessGate }: AppProps) {
  const now = useLiveNow(env.clock);
  const [state, setState] = useState<AppState>(() =>
    loadState(env.storage, env.clock.now()),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncConfig, setSyncConfig] = useState<GistSyncConfig>(() =>
    loadSyncConfig(env.storage),
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() => {
    const initial = loadSyncConfig(env.storage);
    return hasSyncCredentials(initial) && initial.lastSyncedRemoteUpdatedAt
      ? 'synced'
      : 'idle';
  });
  const [syncFeedbackMessage, setSyncFeedbackMessage] = useState<string | null>(
    null,
  );
  const [syncErrorMessage, setSyncErrorMessage] = useState<string | null>(null);
  const [activeConflict, setActiveConflict] = useState<SyncConflictInfo | null>(
    null,
  );
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [isResolvingConflict, setIsResolvingConflict] = useState(false);
  const [localMutationVersion, setLocalMutationVersion] = useState(0);
  const [activeTopModal, setActiveTopModal] = useState<TopModalKind | null>(null);
  const [mobileClockMode, setMobileClockMode] = useState<MobileClockMode>(() =>
    loadMobileClockMode(env.storage),
  );
  const [recurringModalState, setRecurringModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    taskId: string | null;
  }>({
    open: false,
    mode: 'create',
    taskId: null,
  });
  const [limitedModalState, setLimitedModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    taskId: string | null;
  }>({
    open: false,
    mode: 'create',
    taskId: null,
  });
  const [templateImportState, setTemplateImportState] = useState<{
    open: boolean;
    tab: TemplateImportTab;
  }>({
    open: false,
    tab: 'presets',
  });
  const [taskPoolModalOpen, setTaskPoolModalOpen] = useState(false);
  const [isPublishingServerExchange, setIsPublishingServerExchange] = useState(false);
  const [isPullingServerExchange, setIsPullingServerExchange] = useState(false);
  const [lastExchangeRequestedAt, setLastExchangeRequestedAt] = useState<
    string | undefined
  >(undefined);
  const [serverPublishFeedback, setServerPublishFeedback] =
    useState<ServerExchangePublishResult | null>(null);
  const [serverSyncFeedback, setServerSyncFeedback] =
    useState<ScopedServerSyncResult | null>(null);
  const [profileModalState, setProfileModalState] = useState<{
    open: boolean;
    mode: ProfileModalMode;
    editProfileId: string | null;
  }>({
    open: false,
    mode: 'list',
    editProfileId: null,
  });

  // Reconcile Game Day synchronously during render so the UI never displays a stale frame on rollover
  const effectiveState = useMemo(
    () => reconcileGameDay(state, now),
    [state, now],
  );

  // Commit rolled-over state cleanly outside render
  useEffect(() => {
    if (effectiveState !== state) {
      setState(effectiveState);
    }
  }, [effectiveState, state]);

  // Persist state cleanly via effect (pure setState updaters, safe under StrictMode)
  const hasPersistedInitialRef = useRef(false);
  useEffect(() => {
    if (!hasPersistedInitialRef.current) {
      hasPersistedInitialRef.current = true;
      return;
    }
    saveState(env.storage, effectiveState);
  }, [effectiveState, env.storage]);

  // Sync theme attribute and PWA theme-color meta tag to document root
  useEffect(() => {
    const isDark = effectiveState.settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.setAttribute(
      'data-theme',
      effectiveState.settings.theme,
    );
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', isDark ? '#0b111a' : '#f1f5f9');
    }
  }, [effectiveState.settings.theme]);

  const effectiveStateRef = useRef(effectiveState);
  effectiveStateRef.current = effectiveState;

  const syncConfigRef = useRef(syncConfig);
  syncConfigRef.current = syncConfig;

  const isGistSyncRunningRef = useRef(false);
  const localMutationVersionRef = useRef(0);
  const pendingAutoSyncRef = useRef(false);
  const followUpSyncTimerRef = useRef<number | null>(null);

  const clearFollowUpSyncTimer = () => {
    if (followUpSyncTimerRef.current !== null) {
      window.clearTimeout(followUpSyncTimerRef.current);
      followUpSyncTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearFollowUpSyncTimer();
    };
  }, []);

  const bumpLocalMutationVersion = () => {
    localMutationVersionRef.current += 1;
    setLocalMutationVersion(localMutationVersionRef.current);
  };

  const applyMutation = (mutator: (prev: AppState, currentNow: Date) => AppState) => {
    const currentNow = env.clock.now();
    setState((prev) => mutator(reconcileGameDay(prev, currentNow), currentNow));
    bumpLocalMutationVersion();
  };

  const scheduleFollowUpAutoSync = () => {
    const latestConfig = syncConfigRef.current;
    if (!hasSyncCredentials(latestConfig) || !latestConfig.autoSyncEnabled) {
      return;
    }
    clearFollowUpSyncTimer();
    const delayMs = env.syncDebounceMs ?? 1500;
    followUpSyncTimerRef.current = window.setTimeout(() => {
      followUpSyncTimerRef.current = null;
      void runGistSync('auto');
    }, delayMs);
  };

  const runGistSync = async (
    mode: GistSyncMode = 'auto',
    overrideConfig?: GistSyncConfig,
    conflictContext?: SyncConflictInfo,
  ) => {
    const configToUse = overrideConfig
      ? saveSyncConfig(env.storage, overrideConfig)
      : syncConfigRef.current;

    if (overrideConfig) {
      setSyncConfig(configToUse);
      syncConfigRef.current = configToUse;
    }

    if (!hasSyncCredentials(configToUse)) {
      setSyncStatus('idle');
      return;
    }

    if (isGistSyncRunningRef.current) {
      if (mode === 'auto') {
        pendingAutoSyncRef.current = true;
      }
      return;
    }
    clearFollowUpSyncTimer();
    isGistSyncRunningRef.current = true;
    pendingAutoSyncRef.current = false;
    const mutationVersionAtStart = localMutationVersionRef.current;
    setSyncStatus('syncing');
    setSyncErrorMessage(null);
    if (mode !== 'auto') {
      setIsResolvingConflict(true);
    }

    try {
      const currentNow = env.clock.now();
      const result = await performGistSync(
        env.fetch,
        effectiveStateRef.current,
        configToUse,
        currentNow,
        {
          mode,
          knownRemoteState: conflictContext?.remoteState,
          knownRemoteGistUpdatedAt: conflictContext?.remoteGistUpdatedAt,
        },
      );

      const hasMidSyncLocalEdits =
        localMutationVersionRef.current !== mutationVersionAtStart;

      const reconcileMidSyncIncomingState = (
        incomingState: AppState,
        syncedStateUpdatedAt?: string,
      ): AppState => {
        if (!hasMidSyncLocalEdits) {
          return incomingState;
        }
        const mergedWithMidSync = safeMergeAppStates(
          effectiveStateRef.current,
          incomingState,
          env.clock.now(),
        );
        if (
          syncedStateUpdatedAt &&
          mergedWithMidSync.updatedAt === syncedStateUpdatedAt
        ) {
          const baseMs = Math.max(
            Date.parse(mergedWithMidSync.updatedAt) || 0,
            Date.parse(syncedStateUpdatedAt) || 0,
          );
          return {
            ...mergedWithMidSync,
            updatedAt: new Date(baseMs + 1).toISOString(),
          };
        }
        return mergedWithMidSync;
      };

      if (result.kind === 'pushed') {
        const saved = saveSyncConfig(env.storage, result.nextConfig);
        setSyncConfig(saved);
        syncConfigRef.current = saved;
        setActiveConflict(null);
        setConflictModalOpen(false);
        setSyncStatus('synced');
        setSyncFeedbackMessage(
          result.createdNewGist
            ? `已自动创建 Secret Gist (${saved.gistId}) 并完成首次同步。`
            : '已推送最新状态至 Secret Gist。',
        );
        if (hasMidSyncLocalEdits) {
          pendingAutoSyncRef.current = true;
        }
      } else if (result.kind === 'pulled') {
        const saved = saveSyncConfig(env.storage, result.nextConfig);
        setSyncConfig(saved);
        syncConfigRef.current = saved;
        const nextState = reconcileMidSyncIncomingState(
          result.state,
          saved.lastSyncedStateUpdatedAt,
        );
        setState(nextState);
        effectiveStateRef.current = nextState;
        setActiveConflict(null);
        setConflictModalOpen(false);
        setSyncStatus('synced');
        setSyncFeedbackMessage('已从云端 Secret Gist 拉取最新数据。');
        if (hasMidSyncLocalEdits) {
          pendingAutoSyncRef.current = true;
        }
      } else if (result.kind === 'merged') {
        const saved = saveSyncConfig(env.storage, result.nextConfig);
        setSyncConfig(saved);
        syncConfigRef.current = saved;
        const nextState = reconcileMidSyncIncomingState(
          result.state,
          saved.lastSyncedStateUpdatedAt,
        );
        setState(nextState);
        effectiveStateRef.current = nextState;
        setActiveConflict(null);
        setConflictModalOpen(false);
        setSyncStatus('synced');
        setSyncFeedbackMessage('已完成安全合并并同步至 Secret Gist。');
        if (hasMidSyncLocalEdits) {
          pendingAutoSyncRef.current = true;
        }
      } else if (result.kind === 'up-to-date') {
        const saved = saveSyncConfig(env.storage, result.nextConfig);
        setSyncConfig(saved);
        syncConfigRef.current = saved;
        setActiveConflict(null);
        setConflictModalOpen(false);
        setSyncStatus('synced');
        setSyncFeedbackMessage('云端与本机已是最新版本。');
        if (hasMidSyncLocalEdits) {
          pendingAutoSyncRef.current = true;
        }
      } else if (result.kind === 'conflict') {
        pendingAutoSyncRef.current = false;
        setActiveConflict(result.conflict);
        setSyncStatus('conflict');
        setSyncModalOpen(false);
        setConflictModalOpen(true);
        setSyncFeedbackMessage(null);
      } else if (result.kind === 'offline') {
        pendingAutoSyncRef.current = false;
        setSyncStatus('offline');
        setSyncErrorMessage(result.error);
      } else {
        pendingAutoSyncRef.current = false;
        setSyncStatus('error');
        setSyncErrorMessage(result.error);
      }
    } finally {
      isGistSyncRunningRef.current = false;
      setIsResolvingConflict(false);
      if (pendingAutoSyncRef.current) {
        pendingAutoSyncRef.current = false;
        scheduleFollowUpAutoSync();
      }
    }
  };

  // Debounced automatic push on local edits when Secret Gist sync is connected and enabled
  useEffect(() => {
    if (
      localMutationVersion === 0 ||
      !hasSyncCredentials(syncConfig) ||
      !syncConfig.autoSyncEnabled ||
      activeConflict !== null
    ) {
      return;
    }

    const delayMs = env.syncDebounceMs ?? 1500;
    const timerId = window.setTimeout(() => {
      void runGistSync('auto');
    }, delayMs);

    return () => {
      window.clearTimeout(timerId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    localMutationVersion,
    syncConfig.token,
    syncConfig.gistId,
    syncConfig.autoSyncEnabled,
    activeConflict,
    env.syncDebounceMs,
  ]);

  const handleSaveSyncConfig = (nextConfig: GistSyncConfig) => {
    const saved = saveSyncConfig(env.storage, nextConfig);
    setSyncConfig(saved);
    syncConfigRef.current = saved;
    setSyncErrorMessage(null);
    if (!hasSyncCredentials(saved)) {
      setSyncStatus('idle');
    } else if (syncStatus === 'idle' && saved.lastSyncedRemoteUpdatedAt) {
      setSyncStatus('synced');
    }
  };

  const handleDisconnectSync = () => {
    clearFollowUpSyncTimer();
    pendingAutoSyncRef.current = false;
    clearSyncConfig(env.storage);
    const cleared = createDefaultSyncConfig();
    setSyncConfig(cleared);
    syncConfigRef.current = cleared;
    setActiveConflict(null);
    setConflictModalOpen(false);
    setSyncStatus('idle');
    setSyncFeedbackMessage(null);
    setSyncErrorMessage(null);
  };

  const handleImportBackupJson = (
    rawJson: string,
  ): { ok: true; summary: string } | { ok: false; error: string } => {
    const currentNow = env.clock.now();
    const parsed = parseImportedBackup(rawJson, currentNow);
    if (!parsed.ok) {
      return parsed;
    }
    const importedState: AppState = {
      ...parsed.state,
      updatedAt: currentNow.toISOString(),
    };
    setState(importedState);
    effectiveStateRef.current = importedState;
    saveState(env.storage, importedState);
    bumpLocalMutationVersion();
    const summary = summarizeAppStateForSync(importedState);
    return {
      ok: true,
      summary: `已恢复 ${summary.profileCount} 个角色档案、${summary.taskCount} 项任务、${summary.goalCount} 个大目标`,
    };
  };

  const activeProfile = getActiveProfile(effectiveState);
  const snapshot = useMemo(
    () =>
      getGameDaySnapshot(now, {
        resetOffsetMinutes: effectiveState.settings.resetOffsetMinutes,
        localTimeZone: env.localTimeZone,
      }),
    [now, effectiveState.settings.resetOffsetMinutes, env.localTimeZone],
  );

  const progress = useMemo(
    () =>
      calculateDailyProgress(activeProfile, {
        gameDay: snapshot.gameDay,
        cycleAnchorWeekStart: effectiveState.settings.cycleAnchorWeekStart,
        now,
      }),
    [
      activeProfile,
      snapshot.gameDay,
      effectiveState.settings.cycleAnchorWeekStart,
      now,
    ],
  );

  const historySummary = useMemo(
    () =>
      calculateHistorySummary(activeProfile, {
        gameDay: snapshot.gameDay,
        cycleAnchorWeekStart: effectiveState.settings.cycleAnchorWeekStart,
        now,
      }),
    [
      activeProfile,
      snapshot.gameDay,
      effectiveState.settings.cycleAnchorWeekStart,
      now,
    ],
  );

  const compressAvatar = env.compressAvatar ?? compressAvatarFileInBrowser;

  const scopedTargetServerIds = useMemo(
    () => collectAllScopedServerIds(effectiveState.profiles),
    [effectiveState.profiles],
  );

  const topBadges = useMemo(() => {
    const homeSnap =
      activeProfile.homeServerId !== undefined
        ? evaluateServerSnapshot(
            activeProfile.homeServerId,
            effectiveState.scopedServers[String(activeProfile.homeServerId)],
            now,
          )
        : null;
    const radar = evaluateWatchedServersRadar(
      activeProfile.watchedServers,
      effectiveState.scopedServers,
      now,
    );
    const { active: activeGoals } = partitionProfileGoals(activeProfile.goals);

    return {
      historyStreak: historySummary.currentStreak,
      historyAverage: historySummary.averagePercentage,
      shinyTodayCount: radar.shinyToday.length,
      homeShinyToday: Boolean(homeSnap?.shiny.isToday),
      activeGoalsCount: activeGoals.length,
    };
  }, [activeProfile, effectiveState.scopedServers, historySummary, now]);

  const gistConnected =
    hasSyncCredentials(syncConfig) && syncConfig.gistId.trim().length > 0;

  const handlePublishServerExchange = async () => {
    if (isPublishingServerExchange || isPullingServerExchange) {
      return;
    }
    setIsPublishingServerExchange(true);
    setServerPublishFeedback(null);
    setServerSyncFeedback(null);
    try {
      const currentNow = env.clock.now();
      const result = await publishServerExchangeRequestToGist(
        env.fetch,
        syncConfigRef.current,
        scopedTargetServerIds,
        currentNow,
      );
      setServerPublishFeedback(result);
      if (result.ok) {
        setLastExchangeRequestedAt(result.requestedAt);
      }
    } finally {
      setIsPublishingServerExchange(false);
    }
  };

  const handlePullServerExchange = async () => {
    if (isPullingServerExchange || isPublishingServerExchange) {
      return;
    }
    setIsPullingServerExchange(true);
    setServerSyncFeedback(null);
    try {
      const currentNow = env.clock.now();
      const result = await pullServerExchangeFromGist(
        env.fetch,
        syncConfigRef.current,
        scopedTargetServerIds,
        currentNow,
      );
      setServerSyncFeedback(result);
      if (result.ok) {
        if (result.requestedAt) {
          setLastExchangeRequestedAt(result.requestedAt);
        }
        const appliedAt = env.clock.now();
        setState((prev) =>
          applyScopedServerSync(
            reconcileGameDay(prev, appliedAt),
            result.matchedServers,
            appliedAt,
          ),
        );
        bumpLocalMutationVersion();
      }
    } finally {
      setIsPullingServerExchange(false);
    }
  };

  const handleImportLocalExchangeJson = (rawJson: string) => {
    const currentNow = env.clock.now();
    const result = parseServerExchangePayload(
      rawJson,
      scopedTargetServerIds,
      currentNow,
      'local-file',
    );
    setServerPublishFeedback(null);
    setServerSyncFeedback(result);
    if (result.ok) {
      if (result.requestedAt) {
        setLastExchangeRequestedAt(result.requestedAt);
      }
      const appliedAt = env.clock.now();
      setState((prev) =>
        applyScopedServerSync(
          reconcileGameDay(prev, appliedAt),
          result.matchedServers,
          appliedAt,
        ),
      );
      bumpLocalMutationVersion();
    }
  };

  const editingRecurringTask: RecurringTask | null =
    recurringModalState.mode === 'edit' && recurringModalState.taskId
      ? (activeProfile.tasks.find(
          (task): task is RecurringTask =>
            task.id === recurringModalState.taskId && task.kind === 'recurring',
        ) ?? null)
      : null;

  const editingLimitedTask: LimitedTimeTask | null =
    limitedModalState.mode === 'edit' && limitedModalState.taskId
      ? (activeProfile.tasks.find(
          (task): task is LimitedTimeTask =>
            task.id === limitedModalState.taskId && task.kind === 'limited',
        ) ?? null)
      : null;

  const editingRecurringProgress = editingRecurringTask
    ? {
        completed: isTaskCompleted(editingRecurringTask, activeProfile.dailyState),
        counterValue: getTaskCounterValue(editingRecurringTask, activeProfile.dailyState),
      }
    : undefined;

  const absorbableRecurringOptions = editingRecurringTask
    ? getAbsorbableFlatTasks(
        activeProfile,
        editingRecurringTask.id,
        'recurring',
      ).map((task) => toAbsorbableTaskOption(task, activeProfile.dailyState))
    : undefined;

  const editingLimitedProgress = editingLimitedTask
    ? {
        completed: Boolean(editingLimitedTask.completedAt),
        counterValue: editingLimitedTask.counterValue,
      }
    : undefined;

  const absorbableLimitedOptions = editingLimitedTask
    ? getAbsorbableFlatTasks(
        activeProfile,
        editingLimitedTask.id,
        'limited',
      ).map((task) => toAbsorbableTaskOption(task, activeProfile.dailyState))
    : undefined;

  return (
    <div
      data-testid="app-shell"
      data-theme={effectiveState.settings.theme}
      className="tactical-bg min-h-screen text-[var(--text-primary)] transition-colors duration-200"
    >
      <Header
        profiles={effectiveState.profiles}
        activeProfile={activeProfile}
        snapshot={snapshot}
        theme={effectiveState.settings.theme}
        syncStatus={syncStatus}
        activeTopModal={activeTopModal}
        topBadges={topBadges}
        mobileClockMode={mobileClockMode}
        onCycleMobileClockMode={() => {
          setMobileClockMode((prev) => {
            const next = cycleMobileClockMode(prev);
            saveMobileClockMode(env.storage, next);
            return next;
          });
        }}
        onOpenTopModal={(modal) =>
          setActiveTopModal((prev) => (prev === modal ? null : modal))
        }
        onSwitchProfile={(profileId) =>
          applyMutation((prev, currentNow) =>
            switchActiveProfile(prev, profileId, currentNow),
          )
        }
        onOpenCreateProfile={() =>
          setProfileModalState({ open: true, mode: 'create', editProfileId: null })
        }
        onOpenManageProfiles={() =>
          setProfileModalState({ open: true, mode: 'list', editProfileId: null })
        }
        onOpenSyncBackup={() => {
          if (syncStatus === 'conflict' && activeConflict) {
            setConflictModalOpen(true);
          } else {
            setSyncModalOpen(true);
          }
        }}
        onToggleTheme={() =>
          applyMutation((prev, currentNow) =>
            updateSettings(
              prev,
              { theme: prev.settings.theme === 'dark' ? 'light' : 'dark' },
              currentNow,
            ),
          )
        }
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="mx-auto max-w-5xl space-y-4 px-3.5 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:space-y-6 sm:px-6 sm:py-6">
        <DailyProgressBar
          profileName={activeProfile.name}
          homeServerId={activeProfile.homeServerId}
          gameDay={snapshot.gameDay}
          progress={progress}
        />

        <DailyChecklist
          key={activeProfile.id}
          profile={activeProfile}
          now={now}
          currentGameDay={snapshot.gameDay}
          localTimeZone={env.localTimeZone}
          cycleAnchorWeekStart={effectiveState.settings.cycleAnchorWeekStart}
          taskPoolCount={effectiveState.taskPool.length}
          customTemplatesCount={effectiveState.customTemplates.length}
          onOpenAddTaskModal={() => setActiveTopModal('addTask')}
          onOpenTemplateImport={(tab = 'presets') =>
            setTemplateImportState({ open: true, tab })
          }
          onEditRecurringTask={(task) =>
            setRecurringModalState({ open: true, mode: 'edit', taskId: task.id })
          }
          onEditLimitedTask={(task) =>
            setLimitedModalState({ open: true, mode: 'edit', taskId: task.id })
          }
          onTogglePanelCollapsed={(panelKey, collapsed) =>
            applyMutation((prev, currentNow) =>
              updateProfilePreferences(
                prev,
                {
                  collapsedPanels: { [panelKey]: collapsed },
                },
                currentNow,
              ),
            )
          }
          onDeleteTask={(taskId) =>
            applyMutation((prev, currentNow) =>
              deleteTask(prev, taskId, currentNow),
            )
          }
          onToggleTask={(taskId) =>
            applyMutation((prev, currentNow) =>
              toggleTaskCompletion(prev, taskId, currentNow),
            )
          }
          onAdjustCounter={(taskId, delta) =>
            applyMutation((prev, currentNow) =>
              adjustCounterTask(prev, taskId, delta, currentNow),
            )
          }
          onCompleteAllCounter={(taskId) =>
            applyMutation((prev, currentNow) =>
              completeAllCounterTask(prev, taskId, currentNow),
            )
          }
          onToggleSubtask={(taskId, subtaskId) =>
            applyMutation((prev, currentNow) =>
              toggleSubtaskCompletion(prev, taskId, subtaskId, currentNow),
            )
          }
          onAdjustSubtaskCounter={(taskId, subtaskId, delta) =>
            applyMutation((prev, currentNow) =>
              adjustSubtaskCounter(prev, taskId, subtaskId, delta, currentNow),
            )
          }
          onTogglePause={(taskId) =>
            applyMutation((prev, currentNow) =>
              toggleTaskPaused(prev, taskId, currentNow),
            )
          }
          onReorderTask={(sourceTaskId, targetTaskId) =>
            applyMutation((prev, currentNow) =>
              reorderProfileTask(prev, sourceTaskId, targetTaskId, currentNow),
            )
          }
          onRestoreLimitedTask={(taskId) =>
            applyMutation((prev, currentNow) =>
              restoreLimitedTimeTask(prev, taskId, currentNow),
            )
          }
          onPurgeArchivedLimitedTask={(taskId) =>
            applyMutation((prev, currentNow) =>
              purgeArchivedLimitedTask(prev, taskId, currentNow),
            )
          }
          onPurgeAllArchivedLimitedTasks={() =>
            applyMutation((prev, currentNow) =>
              purgeAllArchivedLimitedTasks(prev, currentNow),
            )
          }
        />
      </main>

      {/* Top Modal 1: 7-Day History */}
      <AppModal
        open={activeTopModal === 'history'}
        title="近 7 天完成率趋势"
        subtitle={`${activeProfile.name} · 跨游戏日 (UTC-2) 自动归档`}
        icon={
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]">
            <BarChart3 className="h-5 w-5" aria-hidden="true" />
          </div>
        }
        maxWidthClass="max-w-2xl"
        closeLabel="关闭近 7 天完成率"
        onClose={() => setActiveTopModal(null)}
      >
        <SevenDayHistoryCard summary={historySummary} inModal />
      </AppModal>

      {/* Top Modal 2: Server Intelligence */}
      <AppModal
        open={activeTopModal === 'server'}
        title="服务器周期情报"
        subtitle="纯离线 UTC-2 确定性计算 · GitHub 交换文件 + 本地 Skill 协作同步"
        icon={
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]">
            <Radar className="h-5 w-5" aria-hidden="true" />
          </div>
        }
        maxWidthClass="max-w-4xl"
        closeLabel="关闭服务器情报"
        onClose={() => setActiveTopModal(null)}
      >
        <ServerIntelligencePanel
          profile={activeProfile}
          now={now}
          localTimeZone={env.localTimeZone}
          scopedServers={effectiveState.scopedServers}
          scopedTargetServerIds={scopedTargetServerIds}
          defaultBiWeeklyCalibration={effectiveState.settings.biWeeklyCalibration}
          lastServerSyncAt={effectiveState.lastServerSyncAt}
          lastExchangeRequestedAt={lastExchangeRequestedAt}
          gistConnected={gistConnected}
          isPublishingExchange={isPublishingServerExchange}
          isPullingExchange={isPullingServerExchange}
          publishFeedback={serverPublishFeedback}
          syncFeedback={serverSyncFeedback}
          inModal
          onPublishServerExchange={() => {
            void handlePublishServerExchange();
          }}
          onPullServerExchange={() => {
            void handlePullServerExchange();
          }}
          onImportLocalExchangeJson={handleImportLocalExchangeJson}
          onOpenSyncBackup={() => {
            setActiveTopModal(null);
            setSyncModalOpen(true);
          }}
          onAddWatchedServers={(specs) =>
            applyMutation((prev, currentNow) =>
              addWatchedServers(prev, specs, currentNow),
            )
          }
          onRemoveWatchedServer={(index) =>
            applyMutation((prev, currentNow) =>
              removeWatchedServer(prev, index, currentNow),
            )
          }
          onSaveManualCalibration={(serverId, calibration) =>
            applyMutation((prev, currentNow) =>
              setServerManualCalibration(prev, serverId, calibration, currentNow),
            )
          }
          onClearManualCalibration={(serverId) =>
            applyMutation((prev, currentNow) =>
              clearServerManualCalibration(prev, serverId, currentNow),
            )
          }
          onFlipBiWeeklyCycle={(serverId) =>
            applyMutation((prev, currentNow) =>
              flipBiWeeklyEventSchedule(prev, serverId, currentNow),
            )
          }
          onOpenEditActiveProfile={() => {
            setActiveTopModal(null);
            setProfileModalState({
              open: true,
              mode: 'edit',
              editProfileId: activeProfile.id,
            });
          }}
        />
      </AppModal>

      {/* Top Modal 3: Long-Term Goals */}
      <AppModal
        open={activeTopModal === 'goals'}
        title="长期大目标"
        subtitle={`${activeProfile.name} · 独立追踪长期养成目标，不计入每日进度条`}
        icon={
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]">
            <Flag className="h-5 w-5" aria-hidden="true" />
          </div>
        }
        maxWidthClass="max-w-3xl"
        closeLabel="关闭长期目标"
        onClose={() => setActiveTopModal(null)}
      >
        <GoalsPanel
          key={`goals-${activeProfile.id}`}
          profile={activeProfile}
          compressAvatar={compressAvatar}
          inModal
          onAddGoal={(draft) =>
            applyMutation((prev, currentNow) =>
              addGoal(prev, draft, currentNow),
            )
          }
          onUpdateGoal={(goalId, draft) =>
            applyMutation((prev, currentNow) =>
              updateGoal(prev, goalId, draft, currentNow),
            )
          }
          onUpdateGoalProgress={(goalId, goalProgress) =>
            applyMutation((prev, currentNow) =>
              updateGoalProgress(prev, goalId, goalProgress, currentNow),
            )
          }
          onToggleGoalCompleted={(goalId) =>
            applyMutation((prev, currentNow) =>
              toggleGoalCompleted(prev, goalId, currentNow),
            )
          }
          onDeleteGoal={(goalId) =>
            applyMutation((prev, currentNow) =>
              deleteGoal(prev, goalId, currentNow),
            )
          }
        />
      </AppModal>

      {/* Top Modal 4: Unified Add Task Hub */}
      <AddTaskModal
        open={activeTopModal === 'addTask'}
        taskPoolCount={effectiveState.taskPool.length}
        customTemplatesCount={effectiveState.customTemplates.length}
        onAddQuickDailyTask={(draft) =>
          applyMutation((prev, currentNow) =>
            addRecurringTask(prev, draft, currentNow),
          )
        }
        onOpenCreateRecurring={() =>
          setRecurringModalState({ open: true, mode: 'create', taskId: null })
        }
        onOpenCreateLimited={() =>
          setLimitedModalState({ open: true, mode: 'create', taskId: null })
        }
        onOpenTemplateImport={(tab = 'presets') =>
          setTemplateImportState({ open: true, tab })
        }
        onOpenTaskPoolManager={() => setTaskPoolModalOpen(true)}
        onClose={() => setActiveTopModal(null)}
      />

      {/* Shared Create / Edit Task Modals */}
      <RecurringTaskModal
        open={recurringModalState.open}
        mode={recurringModalState.mode}
        initialTask={editingRecurringTask}
        currentGameDay={snapshot.gameDay}
        now={now}
        localTimeZone={env.localTimeZone}
        cycleAnchorWeekStart={effectiveState.settings.cycleAnchorWeekStart}
        compressAvatar={compressAvatar}
        currentTaskProgress={editingRecurringProgress}
        absorbableTasks={absorbableRecurringOptions}
        onSubmit={(draft) => {
          if (recurringModalState.mode === 'edit' && recurringModalState.taskId) {
            applyMutation((prev, currentNow) =>
              updateRecurringTask(
                prev,
                recurringModalState.taskId!,
                draft,
                currentNow,
              ),
            );
          } else {
            applyMutation((prev, currentNow) =>
              addRecurringTask(prev, draft, currentNow),
            );
          }
        }}
        onTogglePause={
          recurringModalState.mode === 'edit' && recurringModalState.taskId
            ? () => {
                const targetTaskId = recurringModalState.taskId!;
                applyMutation((prev, currentNow) =>
                  toggleTaskPaused(prev, targetTaskId, currentNow),
                );
              }
            : undefined
        }
        onClose={() =>
          setRecurringModalState((prev) => ({ ...prev, open: false, taskId: null }))
        }
      />

      <LimitedTimeTaskModal
        open={limitedModalState.open}
        mode={limitedModalState.mode}
        initialTask={editingLimitedTask}
        now={now}
        localTimeZone={env.localTimeZone}
        compressAvatar={compressAvatar}
        currentTaskProgress={editingLimitedProgress}
        absorbableTasks={absorbableLimitedOptions}
        onSubmit={(draft) => {
          if (limitedModalState.mode === 'edit' && limitedModalState.taskId) {
            applyMutation((prev, currentNow) =>
              updateLimitedTimeTask(
                prev,
                limitedModalState.taskId!,
                draft,
                currentNow,
              ),
            );
          } else {
            applyMutation((prev, currentNow) =>
              addLimitedTimeTask(prev, draft, currentNow),
            );
          }
        }}
        onClose={() =>
          setLimitedModalState((prev) => ({ ...prev, open: false, taskId: null }))
        }
      />

      <ProfileModal
        open={profileModalState.open}
        initialMode={profileModalState.mode}
        initialEditProfileId={profileModalState.editProfileId}
        profiles={effectiveState.profiles}
        activeProfileId={activeProfile.id}
        currentGameDay={snapshot.gameDay}
        cycleAnchorWeekStart={effectiveState.settings.cycleAnchorWeekStart}
        compressAvatar={compressAvatar}
        onSwitchProfile={(profileId) =>
          applyMutation((prev, currentNow) =>
            switchActiveProfile(prev, profileId, currentNow),
          )
        }
        onCreateProfile={(draft) =>
          applyMutation((prev, currentNow) =>
            createProfile(prev, draft, currentNow),
          )
        }
        onUpdateProfile={(profileId, draft) =>
          applyMutation((prev, currentNow) =>
            updateProfile(prev, profileId, draft, currentNow),
          )
        }
        onDeleteProfile={(profileId) =>
          applyMutation((prev, currentNow) =>
            deleteProfile(prev, profileId, currentNow),
          )
        }
        onClose={() =>
          setProfileModalState((prev) => ({ ...prev, open: false }))
        }
      />

      <TemplateImportModal
        open={templateImportState.open}
        initialTab={templateImportState.tab}
        activeProfile={activeProfile}
        customTemplates={effectiveState.customTemplates}
        taskPool={effectiveState.taskPool}
        now={now}
        localTimeZone={env.localTimeZone}
        onImportPresets={(presetIds) =>
          applyMutation((prev, currentNow) =>
            importPresetsToActiveProfile(prev, presetIds, currentNow),
          )
        }
        onSaveCustomTemplate={(draft) =>
          applyMutation((prev, currentNow) =>
            saveProfileAsCustomTemplate(prev, draft, currentNow),
          )
        }
        onImportCustomTemplate={(templateId, selectedIndices) =>
          applyMutation((prev, currentNow) =>
            importCustomTemplateToActiveProfile(
              prev,
              templateId,
              selectedIndices,
              currentNow,
            ),
          )
        }
        onDeleteCustomTemplate={(templateId) =>
          applyMutation((prev, currentNow) =>
            deleteCustomTemplate(prev, templateId, currentNow),
          )
        }
        onImportFromTaskPool={(poolItemIds) =>
          applyMutation((prev, currentNow) =>
            importFromTaskPoolToActiveProfile(prev, poolItemIds, currentNow),
          )
        }
        onOpenTaskPoolManager={() => setTaskPoolModalOpen(true)}
        onClose={() =>
          setTemplateImportState((prev) => ({ ...prev, open: false }))
        }
      />

      <TaskPoolModal
        open={taskPoolModalOpen}
        activeProfileName={activeProfile.name}
        taskPool={effectiveState.taskPool}
        currentGameDay={snapshot.gameDay}
        now={now}
        localTimeZone={env.localTimeZone}
        cycleAnchorWeekStart={effectiveState.settings.cycleAnchorWeekStart}
        compressAvatar={compressAvatar}
        onUpdatePoolItem={(poolItemId, patch) =>
          applyMutation((prev, currentNow) =>
            updateTaskPoolItem(prev, poolItemId, patch, currentNow),
          )
        }
        onDeletePoolItem={(poolItemId) =>
          applyMutation((prev, currentNow) =>
            deleteTaskPoolItem(prev, poolItemId, currentNow),
          )
        }
        onImportPoolItem={(poolItemId) =>
          applyMutation((prev, currentNow) =>
            importFromTaskPoolToActiveProfile(prev, [poolItemId], currentNow),
          )
        }
        onClose={() => setTaskPoolModalOpen(false)}
      />

      <SettingsModal
        open={settingsOpen}
        snapshot={snapshot}
        cycleAnchorWeekStart={effectiveState.settings.cycleAnchorWeekStart}
        onChangeResetOffset={(minutes) =>
          applyMutation((prev, currentNow) =>
            updateSettings(prev, { resetOffsetMinutes: minutes }, currentNow),
          )
        }
        onChangeCycleAnchorWeek={(anchorGameDay) =>
          applyMutation((prev, currentNow) =>
            updateSettings(
              prev,
              { cycleAnchorWeekStart: anchorGameDay },
              currentNow,
            ),
          )
        }
        onOpenSyncBackup={() => setSyncModalOpen(true)}
        onLockAccessGate={onLockAccessGate}
        onClose={() => setSettingsOpen(false)}
      />

      <SyncBackupModal
        open={syncModalOpen}
        state={effectiveState}
        currentGameDay={snapshot.gameDay}
        localTimeZone={env.localTimeZone}
        config={syncConfig}
        status={syncStatus}
        feedbackMessage={syncFeedbackMessage}
        errorMessage={syncErrorMessage}
        hasConflict={activeConflict !== null}
        onSaveConfig={handleSaveSyncConfig}
        onSyncNow={(overrideConfig) => {
          void runGistSync('auto', overrideConfig);
        }}
        onDisconnect={handleDisconnectSync}
        onOpenConflictModal={() => {
          setSyncModalOpen(false);
          setConflictModalOpen(true);
        }}
        onImportBackupJson={handleImportBackupJson}
        onClose={() => setSyncModalOpen(false)}
      />

      <SyncConflictModal
        conflict={conflictModalOpen ? activeConflict : null}
        localTimeZone={env.localTimeZone}
        isResolving={isResolvingConflict}
        errorMessage={syncErrorMessage}
        onSafeMerge={() => {
          if (activeConflict) {
            void runGistSync('merge', undefined, activeConflict);
          }
        }}
        onPullRemote={() => {
          if (activeConflict) {
            void runGistSync('pull', undefined, activeConflict);
          }
        }}
        onOverwriteRemote={() => {
          if (activeConflict) {
            void runGistSync('overwrite', undefined, activeConflict);
          }
        }}
        onDismiss={() => setConflictModalOpen(false)}
      />
    </div>
  );
}
