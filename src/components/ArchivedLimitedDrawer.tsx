import {
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { evaluateLimitedDeadline } from '../domain/schedule';
import { getTaskCategoryDefinition } from '../domain/taskAssets';
import type { LimitedTimeTask } from '../domain/types';
import { TaskIconBadge } from './TaskIconBadge';

interface ArchivedLimitedDrawerProps {
  archivedTasks: LimitedTimeTask[];
  expanded: boolean;
  now: Date;
  localTimeZone?: string;
  onToggleExpanded: () => void;
  onRestoreTask: (taskId: string) => void;
  onPurgeTask: (taskId: string) => void;
  onPurgeAll: () => void;
}

export function ArchivedLimitedDrawer({
  archivedTasks,
  expanded,
  now,
  localTimeZone,
  onToggleExpanded,
  onRestoreTask,
  onPurgeTask,
  onPurgeAll,
}: ArchivedLimitedDrawerProps) {
  if (archivedTasks.length === 0) {
    return null;
  }

  const completedCount = archivedTasks.filter(
    (task) => task.archiveReason === 'completed',
  ).length;
  const expiredCount = archivedTasks.length - completedCount;

  return (
      <section
        aria-label="已结束与已归档限时任务"
        className="tactical-card rounded-2xl p-3.5 sm:p-4"
      >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          className="flex flex-1 items-center justify-between gap-2 text-left"
        >
          <div className="flex flex-wrap items-center gap-2">
            {expanded ? (
              <ChevronDown
                className="h-4 w-4 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
            ) : (
              <ChevronRight
                className="h-4 w-4 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
            )}
            <Archive
              className="h-3.5 w-3.5 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <span className="text-xs font-bold text-[var(--text-primary)]">
              已结束 / 已归档限时活动任务
            </span>
            <span className="rounded-full bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
              {archivedTasks.length}
            </span>
            {completedCount > 0 && (
              <span className="rounded-full bg-[var(--accent-emerald-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-emerald)]">
                已完成 {completedCount}
              </span>
            )}
            {expiredCount > 0 && (
              <span className="rounded-full bg-[var(--accent-rose-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-rose)]">
                已过期 {expiredCount}
              </span>
            )}
          </div>
          <span className="text-[11px] text-[var(--text-muted)]">
            {expanded ? '收起' : '展开查看'}
          </span>
        </button>

        {expanded && (
          <button
            type="button"
            onClick={onPurgeAll}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent-rose)]/35 bg-[var(--accent-rose-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-rose)] transition hover:brightness-110"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            <span>清空全部归档</span>
          </button>
        )}
      </div>

      {expanded && (
        <ul className="mt-3 space-y-2">
          {archivedTasks.map((task) => {
            const categoryDef = getTaskCategoryDefinition(task.category);
            const deadlineInfo = evaluateLimitedDeadline(task.deadlineAt, now, {
              localTimeZone,
            });
            const isExpired = deadlineInfo?.isExpired ?? true;
            const isCompleted = task.archiveReason === 'completed';

            return (
              <li
                key={task.id}
                className="tactical-card-elevated flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 opacity-90"
              >
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <TaskIconBadge
                    icon={task.icon}
                    title={task.title}
                    size="xs"
                    className="mt-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`truncate text-xs font-semibold ${
                          isCompleted
                            ? 'text-[var(--text-muted)] line-through'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {task.title}
                      </span>
                      {isCompleted ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-emerald-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-emerald)]">
                          <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>已完成</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-rose-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-rose)]">
                          <XCircle className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>已过期</span>
                        </span>
                      )}
                      <span
                        className={`rounded-md border px-1.5 py-0.5 text-[10px] ${categoryDef.badgeClass}`}
                      >
                        {categoryDef.label}
                      </span>
                      {task.subtasks && task.subtasks.length > 0 ? (
                        <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                          含 {task.subtasks.length} 项子任务
                        </span>
                      ) : (
                        task.completionMode.type === 'counter' && (
                          <span className="rounded-md bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                            {task.counterValue} / {task.completionMode.targetCount}
                          </span>
                        )
                      )}
                    </div>

                    {deadlineInfo && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[var(--text-muted)]">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        <span>截止 {deadlineInfo.serverDeadlineLabel} 服</span>
                        <span>/</span>
                        <span>{deadlineInfo.localDeadlineLabel} 本地</span>
                      </div>
                    )}

                    {task.notes && (
                      <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                        {task.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isExpired}
                    onClick={() => onRestoreTask(task.id)}
                    aria-label={`恢复 ${task.title}`}
                    title={
                      isExpired
                        ? '已超过截止时间，无法恢复到活跃清单'
                        : '恢复为进行中的置顶限时任务（重置进度）'
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-cyan)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:border-[var(--border-subtle)] disabled:bg-[var(--bg-surface)] disabled:text-[var(--text-muted)] disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>恢复</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onPurgeTask(task.id)}
                    aria-label={`清理 ${task.title}`}
                    title="彻底清理该归档记录"
                    className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--accent-rose-soft)] hover:text-[var(--accent-rose)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
