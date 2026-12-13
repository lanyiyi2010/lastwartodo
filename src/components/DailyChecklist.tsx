import {
  BookmarkPlus,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  Database,
  Filter,
  GripVertical,
  Minus,
  MoreHorizontal,
  Pencil,
  Pin,
  Play,
  Plus,
  Repeat,
  Sparkles,
  Timer,
  Trash2,
} from 'lucide-react';
import { type DragEvent, useMemo, useState } from 'react';
import {
  type DeadlineUrgency,
  type GameDay,
  type TimeWindowSnapshot,
  evaluateDailyTimeWindow,
  evaluateLimitedDeadline,
  formatDurationCompact,
  formatEffectiveRangeSummary,
  formatRecurrenceSummary,
} from '../domain/schedule';
import {
  getSubtaskCounterValue,
  getTaskCounterValue,
  getTaskSubtaskProgress,
  isSubtaskCompleted,
  isTaskCompleted,
  partitionProfileTasks,
} from '../domain/store';
import { TASK_CATEGORIES, getTaskCategoryDefinition } from '../domain/taskAssets';
import type {
  LimitedTimeTask,
  Profile,
  ProfileTask,
  RecurringTask,
  TaskCategoryId,
} from '../domain/types';
import { ArchivedLimitedDrawer } from './ArchivedLimitedDrawer';
import { TaskActionSheet } from './TaskActionSheet';
import { TaskIconBadge } from './TaskIconBadge';
import type { TemplateImportTab } from './TemplateImportModal';

interface DailyChecklistProps {
  profile: Profile;
  now: Date;
  currentGameDay: GameDay;
  localTimeZone?: string;
  cycleAnchorWeekStart: GameDay;
  taskPoolCount: number;
  customTemplatesCount: number;
  onOpenAddTaskModal: () => void;
  onOpenTemplateImport: (tab?: TemplateImportTab) => void;
  onEditRecurringTask: (task: RecurringTask) => void;
  onEditLimitedTask: (task: LimitedTimeTask) => void;
  onTogglePanelCollapsed: (panelKey: string, collapsed: boolean) => void;
  onDeleteTask: (taskId: string) => void;
  onToggleTask: (taskId: string) => void;
  onAdjustCounter: (taskId: string, delta: number) => void;
  onCompleteAllCounter: (taskId: string) => void;
  onToggleSubtask: (taskId: string, subtaskId: string) => void;
  onAdjustSubtaskCounter: (taskId: string, subtaskId: string, delta: number) => void;
  onTogglePause: (taskId: string) => void;
  onReorderTask: (sourceTaskId: string, targetTaskId: string) => void;
  onRestoreLimitedTask: (taskId: string) => void;
  onPurgeArchivedLimitedTask: (taskId: string) => void;
  onPurgeAllArchivedLimitedTasks: () => void;
}

function getDeadlineUrgencyStyles(urgency: DeadlineUrgency): {
  badgeClass: string;
  dotClass: string;
} {
  switch (urgency) {
    case 'critical':
      return {
        badgeClass: 'border-rose-500/50 bg-rose-500/15 text-rose-700 dark:text-rose-300',
        dotClass: 'bg-rose-500 dark:bg-rose-400 animate-pulse',
      };
    case 'soon':
      return {
        badgeClass: 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300',
        dotClass: 'bg-amber-500 dark:bg-amber-400 animate-pulse',
      };
    case 'normal':
      return {
        badgeClass: 'border-violet-500/40 bg-violet-500/12 text-violet-700 dark:text-violet-300',
        dotClass: 'bg-violet-500 dark:bg-violet-400',
      };
    case 'expired':
      return {
        badgeClass: 'border-slate-500/35 bg-slate-500/12 text-slate-600 dark:text-slate-400',
        dotClass: 'bg-slate-400',
      };
  }
}

function getTimeWindowStatusStyles(status: TimeWindowSnapshot['status']): {
  badgeClass: string;
  dotClass: string;
} {
  switch (status) {
    case 'upcoming':
      return {
        badgeClass: 'border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300',
        dotClass: 'bg-sky-500 dark:bg-sky-400',
      };
    case 'active':
      return {
        badgeClass: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
        dotClass: 'bg-emerald-500 dark:bg-emerald-400',
      };
    case 'closing_soon':
      return {
        badgeClass: 'border-amber-500/45 bg-amber-500/15 text-amber-700 dark:text-amber-300',
        dotClass: 'bg-amber-500 dark:bg-amber-400 animate-pulse',
      };
    case 'ended':
      return {
        badgeClass: 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300',
        dotClass: 'bg-rose-500 dark:bg-rose-400',
      };
  }
}

export function DailyChecklist({
  profile,
  now,
  currentGameDay,
  localTimeZone,
  cycleAnchorWeekStart,
  taskPoolCount,
  customTemplatesCount,
  onOpenAddTaskModal,
  onOpenTemplateImport,
  onEditRecurringTask,
  onEditLimitedTask,
  onTogglePanelCollapsed,
  onDeleteTask,
  onToggleTask,
  onAdjustCounter,
  onCompleteAllCounter,
  onToggleSubtask,
  onAdjustSubtaskCounter,
  onTogglePause,
  onReorderTask,
  onRestoreLimitedTask,
  onPurgeArchivedLimitedTask,
  onPurgeAllArchivedLimitedTasks,
}: DailyChecklistProps) {
  const [selectedCategory, setSelectedCategory] = useState<'all' | TaskCategoryId>('all');
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);

  const [completedExpanded, setCompletedExpanded] = useState(true);
  const [pausedExpanded, setPausedExpanded] = useState(true);
  const [unscheduledExpanded, setUnscheduledExpanded] = useState(false);
  const [actionSheetTaskId, setActionSheetTaskId] = useState<string | null>(null);
  const [subtaskExpandedOverrides, setSubtaskExpandedOverrides] = useState<
    Record<string, boolean>
  >({});

  const toggleSubtasksExpanded = (taskId: string, currentExpanded: boolean) => {
    setSubtaskExpandedOverrides((prev) => ({
      ...prev,
      [taskId]: !currentExpanded,
    }));
  };

  const renderInactiveSubtaskBadge = (task: RecurringTask) =>
    task.subtasks && task.subtasks.length > 0 ? (
      <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
        含 {task.subtasks.length} 项子任务
      </span>
    ) : null;

  const actionSheetTask = useMemo(
    () =>
      actionSheetTaskId !== null
        ? (profile.tasks.find((task) => task.id === actionSheetTaskId) ?? null)
        : null,
    [profile.tasks, actionSheetTaskId],
  );

  const closeActionSheet = () => {
    setActionSheetTaskId(null);
  };

  const openActionSheet = (taskId: string) => {
    setActionSheetTaskId(taskId);
  };

  const archivedExpanded = !(profile.preferences.collapsedPanels.archivedLimited ?? true);

  const {
    activeLimited,
    activeRecurring,
    archivedLimited,
    paused,
    notScheduledToday,
  } = useMemo(
    () =>
      partitionProfileTasks(profile, {
        gameDay: currentGameDay,
        cycleAnchorWeekStart,
        now,
      }),
    [profile, currentGameDay, cycleAnchorWeekStart, now],
  );

  const orderedActiveTasks: ProfileTask[] = useMemo(
    () => [...activeLimited, ...activeRecurring],
    [activeLimited, activeRecurring],
  );

  const completedActiveSig = useMemo(
    () =>
      orderedActiveTasks
        .filter((task) => isTaskCompleted(task, profile.dailyState))
        .map((task) => task.id)
        .sort()
        .join(','),
    [orderedActiveTasks, profile.dailyState],
  );
  const [trackedCompletedSig, setTrackedCompletedSig] = useState(completedActiveSig);
  if (trackedCompletedSig !== completedActiveSig) {
    const prevSet = new Set(trackedCompletedSig ? trackedCompletedSig.split(',') : []);
    const nextSet = new Set(completedActiveSig ? completedActiveSig.split(',') : []);
    const transitionedIds: string[] = [];
    for (const id of prevSet) {
      if (!nextSet.has(id)) {
        transitionedIds.push(id);
      }
    }
    for (const id of nextSet) {
      if (!prevSet.has(id)) {
        transitionedIds.push(id);
      }
    }
    setTrackedCompletedSig(completedActiveSig);
    if (transitionedIds.length > 0) {
      setSubtaskExpandedOverrides((prev) => {
        let mutated = false;
        const next = { ...prev };
        for (const id of transitionedIds) {
          if (id in next) {
            delete next[id];
            mutated = true;
          }
        }
        return mutated ? next : prev;
      });
    }
  }

  const categoryCounts = useMemo(() => {
    const counts: Partial<Record<TaskCategoryId, number>> = {};
    for (const task of orderedActiveTasks) {
      counts[task.category] = (counts[task.category] ?? 0) + 1;
    }
    return counts;
  }, [orderedActiveTasks]);

  const visibleCategoryPills = useMemo(
    () =>
      TASK_CATEGORIES.filter(
        (cat) => (categoryCounts[cat.id] ?? 0) > 0 || selectedCategory === cat.id,
      ),
    [categoryCounts, selectedCategory],
  );

  const filteredActiveTasks = useMemo(
    () =>
      selectedCategory === 'all'
        ? orderedActiveTasks
        : orderedActiveTasks.filter((task) => task.category === selectedCategory),
    [orderedActiveTasks, selectedCategory],
  );

  const { pendingTasks, completedTasks } = useMemo(() => {
    const pending: ProfileTask[] = [];
    const completed: ProfileTask[] = [];
    for (const task of filteredActiveTasks) {
      if (isTaskCompleted(task, profile.dailyState)) {
        completed.push(task);
      } else {
        pending.push(task);
      }
    }
    return { pendingTasks: pending, completedTasks: completed };
  }, [filteredActiveTasks, profile.dailyState]);

  const draggedTask =
    draggedTaskId !== null
      ? pendingTasks.find((task) => task.id === draggedTaskId) ?? null
      : null;

  const handleDragStart = (event: DragEvent<HTMLLIElement>, taskId: string) => {
    setDraggedTaskId(taskId);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', taskId);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLLIElement>, targetTask: ProfileTask) => {
    if (!draggedTask || draggedTask.kind !== targetTask.kind) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    if (dragOverTaskId !== targetTask.id) {
      setDragOverTaskId(targetTask.id);
    }
  };

  const handleDrop = (event: DragEvent<HTMLLIElement>, targetTask: ProfileTask) => {
    event.preventDefault();
    const sourceId =
      draggedTaskId ?? event.dataTransfer?.getData('text/plain') ?? null;
    if (sourceId && sourceId !== targetTask.id) {
      onReorderTask(sourceId, targetTask.id);
    }
    setDraggedTaskId(null);
    setDragOverTaskId(null);
  };

  const handleDragEnd = () => {
    setDraggedTaskId(null);
    setDragOverTaskId(null);
  };

  const renderTaskItem = (task: ProfileTask, allowReorder: boolean) => {
    const isLimited = task.kind === 'limited';
    const completed = isTaskCompleted(task, profile.dailyState);
    const isDragging = allowReorder && draggedTaskId === task.id;
    const isDragTarget =
      allowReorder &&
      dragOverTaskId === task.id &&
      draggedTaskId !== null &&
      draggedTaskId !== task.id;

    const categoryDef = getTaskCategoryDefinition(task.category);
    const recurrenceLabel =
      task.kind === 'recurring' ? formatRecurrenceSummary(task.recurrence) : null;
    const rangeLabel =
      task.kind === 'recurring'
        ? formatEffectiveRangeSummary(task.effectiveRange)
        : null;
    const timeWindowSnapshot =
      task.kind === 'recurring' && task.timeWindow
        ? evaluateDailyTimeWindow(task.timeWindow, now, {
            gameDay: currentGameDay,
            localTimeZone,
          })
        : null;
    const deadlineSnapshot =
      task.kind === 'limited'
        ? evaluateLimitedDeadline(task.deadlineAt, now, { localTimeZone })
        : null;
    const subtaskProgress = getTaskSubtaskProgress(task, profile.dailyState);
    const hasSubtasks = subtaskProgress !== null;
    const subtasksExpanded = hasSubtasks
      ? (subtaskExpandedOverrides[task.id] ?? !completed)
      : false;
    const isCounter = !hasSubtasks && task.completionMode.type === 'counter';
    const counterValue = isCounter
      ? getTaskCounterValue(task, profile.dailyState)
      : 0;
    const counterTarget =
      isCounter && task.completionMode.type === 'counter'
        ? task.completionMode.targetCount
        : 1;
    const counterPct = isCounter
      ? Math.min(100, Math.round((counterValue / counterTarget) * 100))
      : 0;

    const isDailyRecurrence =
      task.kind === 'recurring' && task.recurrence.type === 'daily';
    const hasIndependentCycle =
      task.kind === 'recurring' &&
      task.recurrence.type === 'weekOfCycle' &&
      Boolean(task.recurrence.anchorWeekStart);

    return (
      <li
        key={task.id}
        data-task-id={task.id}
        data-task-kind={task.kind}
        data-task-completed={completed ? 'true' : 'false'}
        draggable={allowReorder}
        onDragStart={
          allowReorder ? (event) => handleDragStart(event, task.id) : undefined
        }
        onDragOver={
          allowReorder ? (event) => handleDragOver(event, task) : undefined
        }
        onDrop={allowReorder ? (event) => handleDrop(event, task) : undefined}
        onDragEnd={allowReorder ? handleDragEnd : undefined}
        className={`rounded-2xl border px-3 py-3 transition sm:px-4 sm:py-3.5 ${
          isDragging ? 'opacity-50' : ''
        } ${
          isDragTarget
            ? 'ring-2 ring-[var(--accent-cyan)] ring-offset-1 ring-offset-[var(--bg-canvas)]'
            : ''
        } ${
          completed
            ? 'border-l-4 border-emerald-500/55 border-l-emerald-500 bg-emerald-500/18 shadow-xs dark:border-emerald-400/50 dark:border-l-emerald-400 dark:bg-emerald-500/16'
            : isLimited
              ? 'border-[var(--accent-amber)]/50 bg-gradient-to-r from-[var(--accent-amber-soft)]/50 via-[var(--bg-surface)] to-[var(--bg-surface)] hover:border-[var(--accent-amber)]/80'
              : 'tactical-card hover:border-[var(--border-accent)]'
        }`}
      >
        <div className="flex items-start justify-between gap-2 sm:flex-wrap sm:gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-2 sm:gap-2.5">
            {allowReorder ? (
              <span
                title="拖拽调整任务顺序"
                className="mt-1.5 hidden shrink-0 cursor-grab text-[var(--text-muted)] hover:text-[var(--text-secondary)] active:cursor-grabbing sm:inline-flex"
                aria-hidden="true"
              >
                <GripVertical className="h-4 w-4" />
              </span>
            ) : (
              <span
                className="mt-1.5 hidden h-4 w-4 shrink-0 sm:inline-flex"
                aria-hidden="true"
              />
            )}

            {/* Unified Left-Aligned Checkbox for ALL tasks (enlarged 44x44px hit target on mobile) */}
            <label className="-m-2.5 inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center sm:m-0 sm:mt-1.5 sm:h-5 sm:w-5">
              <input
                type="checkbox"
                checked={completed}
                onChange={() =>
                  isCounter ? onCompleteAllCounter(task.id) : onToggleTask(task.id)
                }
                aria-label={task.title}
                title={
                  hasSubtasks
                    ? completed
                      ? `取消勾选以重置 ${task.title} 全部子任务`
                      : `勾选以一键完成 ${task.title} 全部子任务`
                    : isCounter
                      ? completed
                        ? `取消勾选以重置 ${task.title} 计数`
                        : `勾选以一键填满 ${task.title} (${counterTarget}/${counterTarget})`
                      : completed
                        ? `取消完成 ${task.title}`
                        : `标记完成 ${task.title}`
                }
                className="h-5 w-5 cursor-pointer rounded border-[var(--border-subtle)] accent-[var(--accent-emerald)]"
              />
            </label>

            <TaskIconBadge
              icon={task.icon}
              title={task.title}
              size="sm"
              className="mt-0.5"
            />

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {completed && (
                  <span className="hidden items-center gap-1 rounded-md border border-emerald-500/45 bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:border-emerald-400/45 dark:bg-emerald-400/20 dark:text-emerald-300 sm:inline-flex">
                    <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                    <span>已完成</span>
                  </span>
                )}

                {isLimited && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-amber)]/45 bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-amber)]">
                    <Pin className="h-2.5 w-2.5" aria-hidden="true" />
                    <span className="sm:hidden">限时</span>
                    <span className="hidden sm:inline">
                      {completed ? '限时活动' : '置顶 · 限时活动'}
                    </span>
                  </span>
                )}

                <span
                  className={`text-sm font-semibold transition ${
                    completed
                      ? 'text-emerald-800/85 line-through decoration-emerald-600/75 decoration-2 dark:text-emerald-200/85 dark:decoration-emerald-400/75'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {task.title}
                </span>

                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${categoryDef.badgeClass}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${categoryDef.dotClass}`}
                  />
                  {categoryDef.label}
                </span>

                {recurrenceLabel && (
                  <span
                    className={`${
                      isDailyRecurrence ? 'hidden sm:inline-flex' : 'inline-flex'
                    } items-center gap-1 rounded-md bg-[var(--bg-surface-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]`}
                  >
                    <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                    <span>{recurrenceLabel}</span>
                    {hasIndependentCycle && (
                      <span className="rounded bg-[var(--accent-amber-soft)] px-1 text-[9px] font-bold text-[var(--accent-amber)]">
                        独立
                      </span>
                    )}
                  </span>
                )}

                {rangeLabel && (
                  <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                    {rangeLabel}
                  </span>
                )}

                {hasSubtasks && subtaskProgress && (
                  <button
                    type="button"
                    aria-expanded={subtasksExpanded}
                    aria-label={
                      subtasksExpanded
                        ? `收起 ${task.title} 子任务`
                        : `展开 ${task.title} 子任务`
                    }
                    onClick={() =>
                      toggleSubtasksExpanded(task.id, subtasksExpanded)
                    }
                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums transition hover:brightness-110 ${
                      completed
                        ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                    }`}
                  >
                    {subtasksExpanded ? (
                      <ChevronDown className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>
                      {subtaskProgress.completed}/{subtaskProgress.total}
                    </span>
                  </button>
                )}
              </div>

              {deadlineSnapshot && (
                <div className="mt-1.5 flex flex-nowrap items-center gap-1.5 overflow-hidden text-[11px] sm:flex-wrap sm:overflow-visible">
                  {(() => {
                    const styles = getDeadlineUrgencyStyles(deadlineSnapshot.urgency);
                    return (
                      <span
                        data-deadline-urgency={deadlineSnapshot.urgency}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono font-semibold tabular-nums ${styles.badgeClass}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${styles.dotClass}`}
                        />
                        <Timer className="h-3 w-3" aria-hidden="true" />
                        <span>剩 {deadlineSnapshot.countdownLabel}</span>
                      </span>
                    );
                  })()}
                  <span className="inline-flex min-w-0 items-center gap-1 truncate rounded-md bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    <Clock className="h-3 w-3 shrink-0 text-[var(--accent-amber)]" aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {deadlineSnapshot.serverDeadlineLabel} 服
                    </span>
                    <span className="hidden text-[var(--text-muted)] sm:inline">/</span>
                    <span className="truncate">{deadlineSnapshot.localDeadlineLabel} 本地</span>
                  </span>
                </div>
              )}

              {timeWindowSnapshot && (
                <div className="mt-1.5 flex flex-nowrap items-center gap-1.5 overflow-hidden text-[11px] sm:flex-wrap sm:overflow-visible">
                  {(() => {
                    const styles = getTimeWindowStatusStyles(
                      timeWindowSnapshot.status,
                    );
                    return (
                      <span
                        data-window-status={timeWindowSnapshot.status}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-semibold ${styles.badgeClass}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${styles.dotClass}`}
                        />
                        <span>{timeWindowSnapshot.statusLabel}</span>
                        {timeWindowSnapshot.status === 'upcoming' &&
                          timeWindowSnapshot.msUntilStart > 0 && (
                            <span className="font-mono font-normal">
                              · {formatDurationCompact(timeWindowSnapshot.msUntilStart)}后
                            </span>
                          )}
                        {timeWindowSnapshot.status === 'closing_soon' &&
                          timeWindowSnapshot.msUntilEnd > 0 && (
                            <span className="font-mono font-normal">
                              · 剩{formatDurationCompact(timeWindowSnapshot.msUntilEnd)}
                            </span>
                          )}
                      </span>
                    );
                  })()}
                  <span className="inline-flex min-w-0 items-center gap-1 truncate rounded-md bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    <Clock className="h-3 w-3 shrink-0 text-[var(--accent-cyan)]" aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {timeWindowSnapshot.serverRangeLabel} 服
                    </span>
                    <span className="hidden text-[var(--text-muted)] sm:inline">/</span>
                    <span className="truncate">{timeWindowSnapshot.localRangeLabel} 本地</span>
                  </span>
                </div>
              )}

              {task.notes && (
                <p
                  className={`mt-1 line-clamp-2 text-xs sm:line-clamp-none ${
                    completed
                      ? 'text-emerald-900/75 dark:text-emerald-200/75'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {task.notes}
                </p>
              )}
            </div>
          </div>

          {/* Mobile Right Cluster: Read-only Counter Progress Badge + Single Action Sheet Button */}
          <div className="flex shrink-0 items-center gap-1 sm:hidden">
            {isCounter && (
              <span
                data-testid={`mobile-counter-badge-${task.id}`}
                className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                  completed
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : isLimited
                      ? 'border-[var(--accent-amber)]/45 bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                      : 'border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                }`}
              >
                {counterValue}/{counterTarget}
              </span>
            )}
            <button
              type="button"
              onClick={() => openActionSheet(task.id)}
              aria-label={`更多操作 ${task.title}`}
              title="任务操作"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] active:bg-[var(--bg-surface-hover)]"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Desktop Right Cluster: Inline Counter Stepper + Edit & Delete */}
          <div className="hidden flex-wrap items-center gap-2 sm:flex">
            {isCounter && (
              <div
                aria-label={`${task.title} 计次控制`}
                className="flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2 py-1"
              >
                <button
                  type="button"
                  disabled={counterValue <= 0}
                  onClick={() => onAdjustCounter(task.id, -1)}
                  aria-label={`减少 ${task.title} 计数`}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>

                <div className="min-w-[3.5rem] text-center">
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${
                      completed
                        ? 'text-emerald-600 dark:text-emerald-300'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {counterValue} / {counterTarget}
                  </span>
                  <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                    <div
                      className={`h-full rounded-full transition-all ${
                        completed
                          ? 'bg-[var(--accent-emerald)]'
                          : isLimited
                            ? 'bg-[var(--accent-amber)]'
                            : 'bg-[var(--accent-cyan)]'
                      }`}
                      style={{ width: `${counterPct}%` }}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={counterValue >= counterTarget}
                  onClick={() => onAdjustCounter(task.id, 1)}
                  aria-label={`增加 ${task.title} 计数`}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--accent-cyan)] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  task.kind === 'limited'
                    ? onEditLimitedTask(task)
                    : onEditRecurringTask(task)
                }
                aria-label={`编辑 ${task.title}`}
                title="编辑任务"
                className="rounded-lg p-2 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--accent-cyan)]"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteTask(task.id)}
                aria-label={`删除 ${task.title}`}
                title="删除任务"
                className="rounded-lg p-2 text-[var(--text-secondary)] transition hover:bg-[var(--accent-rose-soft)] hover:text-[var(--accent-rose)]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {hasSubtasks &&
          subtasksExpanded &&
          task.kind === 'recurring' &&
          task.subtasks && (
            <div
              data-subtask-list={task.id}
              className="mt-2.5 ml-5 space-y-1.5 border-l-2 border-[var(--border-subtle)] pl-3 sm:ml-7"
            >
              {task.subtasks.map((sub) => {
                const subCompleted = isSubtaskCompleted(sub, profile.dailyState);
                const subIsCounter = sub.completionMode.type === 'counter';
                const subCounterValue = subIsCounter
                  ? getSubtaskCounterValue(sub, profile.dailyState)
                  : 0;
                const subTarget =
                  sub.completionMode.type === 'counter'
                    ? sub.completionMode.targetCount
                    : 1;

                return (
                  <div
                    key={sub.id}
                    data-subtask-id={sub.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 transition ${
                      subCompleted
                        ? 'border-emerald-500/35 bg-emerald-500/10 dark:border-emerald-400/30'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <label className="-m-1 inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center sm:m-0 sm:mt-0.5 sm:h-4 sm:w-4">
                        <input
                          type="checkbox"
                          checked={subCompleted}
                          onChange={() => onToggleSubtask(task.id, sub.id)}
                          aria-label={sub.title}
                          title={
                            subIsCounter
                              ? subCompleted
                                ? `取消勾选以重置 ${sub.title} 计数`
                                : `勾选以一键填满 ${sub.title} (${subTarget}/${subTarget})`
                              : subCompleted
                                ? `取消完成 ${sub.title}`
                                : `标记完成 ${sub.title}`
                          }
                          className="h-4 w-4 cursor-pointer rounded border-[var(--border-subtle)] accent-[var(--accent-emerald)]"
                        />
                      </label>
                      <div className="min-w-0 flex-1">
                        <span
                          className={`block truncate text-xs font-medium ${
                            subCompleted
                              ? 'text-emerald-800/80 line-through decoration-emerald-600/70 dark:text-emerald-200/80'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {sub.title}
                        </span>
                        {sub.notes && (
                          <p className="truncate text-[11px] text-[var(--text-muted)]">
                            {sub.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    {subIsCounter && (
                      <div
                        aria-label={`${sub.title} 计次控制`}
                        className="flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5"
                      >
                        <button
                          type="button"
                          disabled={subCounterValue <= 0}
                          onClick={() => onAdjustSubtaskCounter(task.id, sub.id, -1)}
                          aria-label={`减少 ${sub.title} 计数`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <Minus className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <span
                          className={`min-w-[2.75rem] text-center font-mono text-[11px] font-bold tabular-nums ${
                            subCompleted
                              ? 'text-emerald-600 dark:text-emerald-300'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {subCounterValue} / {subTarget}
                        </span>
                        <button
                          type="button"
                          disabled={subCounterValue >= subTarget}
                          onClick={() => onAdjustSubtaskCounter(task.id, sub.id, 1)}
                          aria-label={`增加 ${sub.title} 计数`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--accent-cyan)] disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
      </li>
    );
  };

  return (
    <div className="space-y-5">
      <section aria-label="每日任务清单" className="space-y-4">
        {orderedActiveTasks.length > 0 && (
          <div
            role="group"
            aria-label="任务分类筛选"
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-2.5 py-2 sm:flex-wrap sm:overflow-visible sm:px-3"
          >
            <span className="mr-1 inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-medium text-[var(--text-muted)]">
              <Filter className="h-3 w-3" aria-hidden="true" />
              <span>分类筛选</span>
            </span>

            <button
              type="button"
              aria-pressed={selectedCategory === 'all'}
              onClick={() => setSelectedCategory('all')}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                selectedCategory === 'all'
                  ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] font-semibold text-[var(--accent-cyan)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>全部</span>
              <span className="font-mono text-[10px] opacity-80">
                {orderedActiveTasks.length}
              </span>
            </button>

            {visibleCategoryPills.map((cat) => {
              const active = selectedCategory === cat.id;
              const count = categoryCounts[cat.id] ?? 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                    active
                      ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] font-semibold text-[var(--accent-cyan)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${cat.dotClass}`} />
                  <span>{cat.label}</span>
                  <span className="font-mono text-[10px] opacity-80">{count}</span>
                </button>
              );
            })}
          </div>
        )}

        {orderedActiveTasks.length === 0 ? (
          <div className="tactical-card flex flex-col items-center justify-center rounded-2xl px-6 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-surface-elevated)] text-[var(--accent-cyan)]">
              <ClipboardList className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
              今日清单还是空的
            </h3>
            <p className="mt-1 max-w-md text-xs text-[var(--text-muted)]">
              {profile.tasks.length === 0
                ? '一键导入精选游戏预设模板（含 13 项每日必做与 11 项周期/周常/月常），或点击顶部「新增任务」自由创建。'
                : '今日暂无排期中的活跃任务。可点击顶部「新增任务」，或从模板 / 公共任务池导入。'}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onOpenAddTaskModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-cyan)] transition hover:brightness-110"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>打开新增任务</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenTemplateImport('presets')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-cyan)] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:brightness-110"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>导入内置预设模板</span>
              </button>
              {customTemplatesCount > 0 && (
                <button
                  type="button"
                  onClick={() => onOpenTemplateImport('custom')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-cyan)] transition hover:brightness-110"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>使用自定义模板 ({customTemplatesCount})</span>
                </button>
              )}
              {taskPoolCount > 0 && (
                <button
                  type="button"
                  onClick={() => onOpenTemplateImport('pool')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-accent)]"
                >
                  <Database className="h-3.5 w-3.5 text-[var(--accent-emerald)]" aria-hidden="true" />
                  <span>从公共任务池导入 ({taskPoolCount})</span>
                </button>
              )}
            </div>
          </div>
        ) : filteredActiveTasks.length === 0 ? (
          <div className="tactical-card flex flex-col items-center justify-center rounded-2xl px-6 py-10 text-center">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              当前分类下暂无活跃任务
            </p>
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className="mt-2.5 rounded-lg border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-cyan)] transition hover:brightness-110"
            >
              查看全部今日任务
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Group 1: Pending Tasks */}
            <section aria-label="待完成任务" className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-cyan)]" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                    待完成
                  </h2>
                  <span className="rounded-full border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--accent-cyan)]">
                    {pendingTasks.length}
                  </span>
                </div>
                {pendingTasks.length > 0 && (
                  <span className="hidden text-[11px] text-[var(--text-muted)] sm:inline">
                    点击左侧勾选框快速完成
                  </span>
                )}
              </div>

              {pendingTasks.length === 0 ? (
                <div
                  role="status"
                  className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/45 bg-emerald-500/15 px-4 py-3.5 text-emerald-700 dark:border-emerald-400/40 dark:bg-emerald-500/15 dark:text-emerald-300"
                >
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <div>
                      <div className="text-sm font-bold">今日任务已全部完成</div>
                      <p className="text-xs opacity-85">
                        当前视图下的排期任务已全部打卡完毕，可在下方「已完成」分组随时查看或取消勾选。
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <ul aria-label="待完成任务列表" className="space-y-2.5">
                  {pendingTasks.map((task) => renderTaskItem(task, true))}
                </ul>
              )}
            </section>

            {/* Group 2: Completed Tasks (Only shown when count > 0) */}
            {completedTasks.length > 0 && (
              <section
                aria-label="已完成任务"
                className="rounded-2xl border border-emerald-500/35 bg-emerald-500/[0.06] p-3.5 dark:border-emerald-400/30 dark:bg-emerald-500/[0.07] sm:p-4"
              >
                <button
                  type="button"
                  onClick={() => setCompletedExpanded((prev) => !prev)}
                  aria-expanded={completedExpanded}
                  className="flex w-full items-center justify-between gap-2 text-left"
                >
                  <div className="flex items-center gap-2">
                    {completedExpanded ? (
                      <ChevronDown
                        className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRight
                        className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                    )}
                    <CheckCircle2
                      className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      已完成
                    </h2>
                    <span className="rounded-full border border-emerald-500/45 bg-emerald-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      {completedTasks.length}
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-emerald-700/80 dark:text-emerald-300/80">
                    {completedExpanded ? '收起已完成' : '展开已完成'}
                  </span>
                </button>

                {completedExpanded && (
                  <ul aria-label="已完成任务列表" className="mt-3 space-y-2.5">
                    {completedTasks.map((task) => renderTaskItem(task, false))}
                  </ul>
                )}
              </section>
            )}
          </div>
        )}
      </section>

      {/* Paused Tasks Section */}
      {paused.length > 0 && (
        <section
          aria-label="已暂停任务"
          className="tactical-card rounded-2xl p-4"
        >
          <button
            type="button"
            onClick={() => setPausedExpanded((prev) => !prev)}
            aria-expanded={pausedExpanded}
            className="flex w-full items-center justify-between text-left"
          >
            <div className="flex items-center gap-2">
              {pausedExpanded ? (
                <ChevronDown className="h-4 w-4 text-[var(--accent-amber)]" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4 text-[var(--accent-amber)]" aria-hidden="true" />
              )}
              <span className="text-xs font-bold text-[var(--text-primary)]">
                已暂停任务（不计入今日进度条）
              </span>
              <span className="rounded-full bg-[var(--accent-amber-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-amber)]">
                {paused.length}
              </span>
            </div>
            <span className="text-[11px] text-[var(--text-muted)]">
              {pausedExpanded ? '收起' : '展开'}
            </span>
          </button>

          {pausedExpanded && (
            <ul className="mt-3 space-y-2">
              {paused.map((task) => {
                const categoryDef = getTaskCategoryDefinition(task.category);
                return (
                  <li
                    key={task.id}
                    className="tactical-card-elevated flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 opacity-85"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <TaskIconBadge icon={task.icon} title={task.title} size="xs" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-[var(--text-secondary)]">
                            {task.title}
                          </span>
                          <span className="rounded-md bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-amber)]">
                            已暂停
                          </span>
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] ${categoryDef.badgeClass}`}
                          >
                            {categoryDef.label}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                            <span>{formatRecurrenceSummary(task.recurrence)}</span>
                            {task.recurrence.type === 'weekOfCycle' &&
                              Boolean(task.recurrence.anchorWeekStart) && (
                                <span className="rounded bg-[var(--accent-amber-soft)] px-1 text-[9px] font-bold text-[var(--accent-amber)]">
                                  独立
                                </span>
                              )}
                          </span>
                          {renderInactiveSubtaskBadge(task)}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onTogglePause(task.id)}
                        aria-label={`启用 ${task.title}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent-emerald)]/40 bg-[var(--accent-emerald-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-emerald)] transition hover:brightness-110"
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        <span>启用</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openActionSheet(task.id)}
                        aria-label={`更多操作 ${task.title}`}
                        title="任务操作"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] sm:hidden"
                      >
                        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <div className="hidden items-center gap-1 sm:flex">
                        <button
                          type="button"
                          onClick={() => onEditRecurringTask(task)}
                          aria-label={`编辑 ${task.title}`}
                          className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--accent-cyan)]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          aria-label={`删除 ${task.title}`}
                          className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--accent-rose-soft)] hover:text-[var(--accent-rose)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Not Scheduled Today Section */}
      {notScheduledToday.length > 0 && (
        <section
          aria-label="非今日排期任务"
          className="tactical-card rounded-2xl p-4"
        >
          <button
            type="button"
            onClick={() => setUnscheduledExpanded((prev) => !prev)}
            aria-expanded={unscheduledExpanded}
            className="flex w-full items-center justify-between text-left"
          >
            <div className="flex items-center gap-2">
              {unscheduledExpanded ? (
                <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
              )}
              <CalendarClock className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              <span className="text-xs font-bold text-[var(--text-secondary)]">
                非今日排期任务（未到周期或不在生效区间）
              </span>
              <span className="rounded-full bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-muted)]">
                {notScheduledToday.length}
              </span>
            </div>
            <span className="text-[11px] text-[var(--text-muted)]">
              {unscheduledExpanded ? '收起' : '查看全部'}
            </span>
          </button>

          {unscheduledExpanded && (
            <ul className="mt-3 space-y-2">
              {notScheduledToday.map((task) => {
                const rangeLabel = formatEffectiveRangeSummary(task.effectiveRange);
                return (
                  <li
                    key={task.id}
                    className="tactical-card-elevated flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <TaskIconBadge icon={task.icon} title={task.title} size="xs" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                            {task.title}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                            <span>{formatRecurrenceSummary(task.recurrence)}</span>
                            {task.recurrence.type === 'weekOfCycle' &&
                              Boolean(task.recurrence.anchorWeekStart) && (
                                <span className="rounded bg-[var(--accent-amber-soft)] px-1 text-[9px] font-bold text-[var(--accent-amber)]">
                                  独立
                                </span>
                              )}
                          </span>
                          {rangeLabel && (
                            <span className="rounded-md bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                              {rangeLabel}
                            </span>
                          )}
                          {renderInactiveSubtaskBadge(task)}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openActionSheet(task.id)}
                        aria-label={`更多操作 ${task.title}`}
                        title="任务操作"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] sm:hidden"
                      >
                        <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <div className="hidden items-center gap-1 sm:flex">
                        <button
                          type="button"
                          onClick={() => onEditRecurringTask(task)}
                          aria-label={`编辑 ${task.title}`}
                          className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--accent-cyan)]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          aria-label={`删除 ${task.title}`}
                          className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--accent-rose-soft)] hover:text-[var(--accent-rose)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      <ArchivedLimitedDrawer
        archivedTasks={archivedLimited}
        expanded={archivedExpanded}
        now={now}
        localTimeZone={localTimeZone}
        onToggleExpanded={() =>
          onTogglePanelCollapsed('archivedLimited', archivedExpanded)
        }
        onRestoreTask={onRestoreLimitedTask}
        onPurgeTask={onPurgeArchivedLimitedTask}
        onPurgeAll={onPurgeAllArchivedLimitedTasks}
      />

      {/* Mobile Task Bottom Action Sheet */}
      {(() => {
        if (!actionSheetTask) {
          return null;
        }
        const isActiveInTodayList = orderedActiveTasks.some(
          (task) => task.id === actionSheetTask.id,
        );
        const sheetIsPaused =
          actionSheetTask.kind === 'recurring' && actionSheetTask.paused;
        const sheetIsUnscheduled =
          actionSheetTask.kind === 'recurring' &&
          !actionSheetTask.paused &&
          !isActiveInTodayList;
        const sheetHasSubtasks =
          actionSheetTask.kind === 'recurring' &&
          Boolean(actionSheetTask.subtasks && actionSheetTask.subtasks.length > 0);
        const allowCounter =
          isActiveInTodayList &&
          !sheetHasSubtasks &&
          actionSheetTask.completionMode.type === 'counter';
        const counterValue = allowCounter
          ? getTaskCounterValue(actionSheetTask, profile.dailyState)
          : 0;
        const counterTarget =
          actionSheetTask.completionMode.type === 'counter'
            ? actionSheetTask.completionMode.targetCount
            : 1;
        const subtitle = sheetIsPaused
          ? '已暂停任务'
          : sheetIsUnscheduled
            ? '非今日排期任务'
            : actionSheetTask.kind === 'limited'
              ? '限时活动任务'
              : '周期任务';

        return (
          <TaskActionSheet
            task={actionSheetTask}
            allowCounter={allowCounter}
            counterValue={counterValue}
            counterTarget={counterTarget}
            completed={isTaskCompleted(actionSheetTask, profile.dailyState)}
            subtitle={subtitle}
            onAdjustCounter={onAdjustCounter}
            onEdit={(target) => {
              if (target.kind === 'limited') {
                onEditLimitedTask(target);
              } else {
                onEditRecurringTask(target);
              }
            }}
            onDelete={onDeleteTask}
            onClose={closeActionSheet}
          />
        );
      })()}
    </div>
  );
}
