import {
  Database,
  Download,
  Flame,
  Pencil,
  Repeat,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  type GameDay,
  evaluateLimitedDeadline,
  formatRecurrenceSummary,
} from '../domain/schedule';
import { getTaskCategoryDefinition } from '../domain/taskAssets';
import type {
  LimitedTimeSubtask,
  LimitedTimeTask,
  LimitedTimeTaskDraft,
  RecurringSubtask,
  RecurringTask,
  RecurringTaskDraft,
  TaskPoolItem,
} from '../domain/types';
import type { AvatarCompressorFn } from '../env/types';
import { LimitedTimeTaskModal } from './LimitedTimeTaskModal';
import { RecurringTaskModal } from './RecurringTaskModal';
import {
  SubtaskBundleSummary,
  SubtaskCountBadge,
  matchesSubtaskKeyword,
} from './SubtaskBundleSummary';
import { TaskIconBadge } from './TaskIconBadge';

interface TaskPoolModalProps {
  open: boolean;
  activeProfileName: string;
  taskPool: TaskPoolItem[];
  currentGameDay: GameDay;
  now: Date;
  localTimeZone?: string;
  cycleAnchorWeekStart: GameDay;
  compressAvatar: AvatarCompressorFn;
  onUpdatePoolItem: (
    poolItemId: string,
    patch: RecurringTaskDraft | LimitedTimeTaskDraft,
  ) => void;
  onDeletePoolItem: (poolItemId: string) => void;
  onImportPoolItem: (poolItemId: string) => void;
  onClose: () => void;
}

function poolItemToEditableRecurringTask(
  item: Extract<TaskPoolItem, { kind: 'recurring' }>,
): RecurringTask {
  const subtasks: RecurringSubtask[] | undefined =
    item.subtasks && item.subtasks.length > 0
      ? item.subtasks.map((sub, idx) => ({
          id: `${item.id}-sub-${idx}`,
          title: sub.title,
          ...(sub.notes ? { notes: sub.notes } : {}),
          completionMode:
            sub.completionMode.type === 'counter'
              ? { type: 'counter', targetCount: sub.completionMode.targetCount }
              : { type: 'checkbox' },
        }))
      : undefined;
  return {
    id: item.id,
    kind: 'recurring',
    title: item.title,
    notes: item.notes,
    category: item.category,
    icon: item.icon,
    completionMode: item.completionMode,
    ...(subtasks ? { subtasks } : {}),
    recurrence: item.recurrence,
    timeWindow: item.timeWindow,
    effectiveRange: item.effectiveRange,
    paused: Boolean(item.paused),
    order: 0,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

function poolItemToEditableLimitedTask(
  item: Extract<TaskPoolItem, { kind: 'limited' }>,
): LimitedTimeTask {
  const subtasks: LimitedTimeSubtask[] | undefined =
    item.subtasks && item.subtasks.length > 0
      ? item.subtasks.map((sub, idx) => ({
          id: `${item.id}-sub-${idx}`,
          title: sub.title,
          ...(sub.notes ? { notes: sub.notes } : {}),
          completionMode:
            sub.completionMode.type === 'counter'
              ? { type: 'counter', targetCount: sub.completionMode.targetCount }
              : { type: 'checkbox' },
          completed: false,
          counterValue: 0,
        }))
      : undefined;
  return {
    id: item.id,
    kind: 'limited',
    title: item.title,
    notes: item.notes,
    category: item.category,
    icon: item.icon,
    completionMode: item.completionMode,
    ...(subtasks ? { subtasks } : {}),
    deadlineAt: item.deadlineAt,
    counterValue: 0,
    order: 0,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export function TaskPoolModal({
  open,
  activeProfileName,
  taskPool,
  currentGameDay,
  now,
  localTimeZone,
  cycleAnchorWeekStart,
  compressAvatar,
  onUpdatePoolItem,
  onDeletePoolItem,
  onImportPoolItem,
  onClose,
}: TaskPoolModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'recurring' | 'limited'>('all');
  const [editingPoolId, setEditingPoolId] = useState<string | null>(null);
  const [importedFeedbackId, setImportedFeedbackId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setEditingPoolId(null);
      setImportedFeedbackId(null);
      return;
    }
    setSearchQuery('');
    setKindFilter('all');
    setEditingPoolId(null);
    setImportedFeedbackId(null);
  }, [open]);

  useEffect(() => {
    if (!open || editingPoolId !== null) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, editingPoolId, onClose]);

  const editingItem = useMemo(
    () =>
      editingPoolId !== null
        ? (taskPool.find((item) => item.id === editingPoolId) ?? null)
        : null,
    [taskPool, editingPoolId],
  );

  const filteredItems = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    return taskPool.filter((item) => {
      if (kindFilter !== 'all' && item.kind !== kindFilter) {
        return false;
      }
      if (!keyword) {
        return true;
      }
      const catLabel = getTaskCategoryDefinition(item.category).label.toLowerCase();
      return (
        item.title.toLowerCase().includes(keyword) ||
        (item.notes?.toLowerCase().includes(keyword) ?? false) ||
        catLabel.includes(keyword) ||
        matchesSubtaskKeyword(item.subtasks, keyword)
      );
    });
  }, [taskPool, searchQuery, kindFilter]);

  if (!open) {
    return null;
  }

  // Render full-fidelity editor when editing a pooled entry (single active dialog for clean accessibility)
  if (editingItem && editingItem.kind === 'recurring') {
    return (
      <RecurringTaskModal
        open
        mode="edit"
        headingOverride="编辑公共任务池周期任务条目"
        initialTask={poolItemToEditableRecurringTask(editingItem)}
        currentGameDay={currentGameDay}
        now={now}
        localTimeZone={localTimeZone}
        cycleAnchorWeekStart={cycleAnchorWeekStart}
        compressAvatar={compressAvatar}
        hideCaptureToTaskPool
        onSubmit={(draft) => {
          onUpdatePoolItem(editingItem.id, draft);
        }}
        onClose={() => setEditingPoolId(null)}
      />
    );
  }

  if (editingItem && editingItem.kind === 'limited') {
    return (
      <LimitedTimeTaskModal
        open
        mode="edit"
        headingOverride="编辑公共任务池限时活动条目"
        initialTask={poolItemToEditableLimitedTask(editingItem)}
        now={now}
        localTimeZone={localTimeZone}
        compressAvatar={compressAvatar}
        hideCaptureToTaskPool
        onSubmit={(draft) => {
          onUpdatePoolItem(editingItem.id, draft);
        }}
        onClose={() => setEditingPoolId(null)}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-pool-modal-heading"
      onClick={onClose}
    >
      <div
        className="tactical-card flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border-b-0 shadow-2xl sm:max-h-[90vh] sm:rounded-2xl sm:border-b"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-[var(--border-subtle)] sm:hidden" />

        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]">
              <Database className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="task-pool-modal-heading"
                className="truncate text-base font-bold text-[var(--text-primary)]"
              >
                公共任务池管理
              </h2>
              <p className="truncate text-xs text-[var(--text-muted)]">
                共 {taskPool.length} 项共享定义 · 编辑或删除任务池条目不会影响各角色档案已导入的独立副本
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭任务池管理"
            className="shrink-0 rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Search & Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/60 px-4 py-2.5 sm:px-5 sm:py-3">
          <div className="relative min-w-[200px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              aria-label="搜索任务池"
              placeholder="搜索任务池条目标题、备注或分类..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'recurring', label: '周期任务' },
                { id: 'limited', label: '限时活动' },
              ] as const
            ).map((filter) => (
              <button
                key={filter.id}
                type="button"
                aria-pressed={kindFilter === filter.id}
                onClick={() => setKindFilter(filter.id)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  kindFilter === filter.id
                    ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        {/* Pool Entries List */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          {taskPool.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] px-4 py-12 text-center text-xs text-[var(--text-muted)]">
              任务池目前为空。在任意角色档案新建周期任务或限时活动任务时，系统会自动收录其定义到任务池。
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] px-4 py-10 text-center text-xs text-[var(--text-muted)]">
              未找到匹配「{searchQuery}」的任务池条目。
            </div>
          ) : (
            <ul className="space-y-2.5">
              {filteredItems.map((item) => {
                const catDef = getTaskCategoryDefinition(item.category);
                const deadlineSnap =
                  item.kind === 'limited'
                    ? evaluateLimitedDeadline(item.deadlineAt, now, { localTimeZone })
                    : null;
                const justImported = importedFeedbackId === item.id;

                return (
                  <li
                    key={item.id}
                    className="tactical-card-elevated flex flex-wrap items-start justify-between gap-3 rounded-xl px-3.5 py-3"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <TaskIconBadge
                        icon={item.icon}
                        title={item.title}
                        size="sm"
                        className="mt-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-[var(--text-primary)]">
                            {item.title}
                          </span>
                          {item.kind === 'limited' ? (
                            <span className="inline-flex items-center gap-0.5 rounded bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-amber)]">
                              <Flame className="h-2.5 w-2.5" aria-hidden="true" />
                              限时活动
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                              <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                              {formatRecurrenceSummary(item.recurrence)}
                            </span>
                          )}
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] ${catDef.badgeClass}`}
                          >
                            {catDef.label}
                          </span>
                          {item.subtasks && item.subtasks.length > 0 ? (
                            <SubtaskCountBadge count={item.subtasks.length} />
                          ) : (
                            item.completionMode.type === 'counter' && (
                              <span className="rounded bg-[var(--accent-cyan-soft)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-cyan)]">
                                {item.completionMode.targetCount}/
                                {item.completionMode.targetCount}
                              </span>
                            )
                          )}
                        </div>
                        {deadlineSnap && (
                          <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                            截止：{deadlineSnap.serverDeadlineLabel} 服（{deadlineSnap.countdownLabel}）
                          </p>
                        )}
                        {item.notes && (
                          <p className="mt-1 text-xs text-[var(--text-secondary)]">
                            {item.notes}
                          </p>
                        )}
                        {item.subtasks && item.subtasks.length > 0 && (
                          <SubtaskBundleSummary
                            parentTitle={item.title}
                            subtasks={item.subtasks}
                          />
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onImportPoolItem(item.id);
                          setImportedFeedbackId(item.id);
                        }}
                        aria-label={`导入 ${item.title} 到 ${activeProfileName}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-cyan)] transition hover:brightness-110"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{justImported ? '已导入' : '导入'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingPoolId(item.id)}
                        aria-label={`编辑任务池条目 ${item.title}`}
                        title="编辑任务池条目"
                        className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--accent-cyan)]"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePoolItem(item.id)}
                        aria-label={`删除任务池条目 ${item.title}`}
                        title="删除任务池条目"
                        className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--accent-rose-soft)] hover:text-[var(--accent-rose)]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/60 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-5 sm:py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-accent)]"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
