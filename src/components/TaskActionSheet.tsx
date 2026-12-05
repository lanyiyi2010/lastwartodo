import { Minus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ProfileTask } from '../domain/types';
import { TaskIconBadge } from './TaskIconBadge';

export interface TaskActionSheetProps {
  task: ProfileTask | null;
  allowCounter: boolean;
  counterValue: number;
  counterTarget: number;
  completed: boolean;
  subtitle: string;
  onAdjustCounter: (taskId: string, delta: number) => void;
  onEdit: (task: ProfileTask) => void;
  onDelete: (taskId: string) => void;
  onClose: () => void;
}

export function TaskActionSheet({
  task,
  allowCounter,
  counterValue,
  counterTarget,
  completed,
  subtitle,
  onAdjustCounter,
  onEdit,
  onDelete,
  onClose,
}: TaskActionSheetProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    setConfirmingDelete(false);
  }, [task?.id]);

  useEffect(() => {
    if (!task) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [task, onClose]);

  if (!task) {
    return null;
  }

  const isLimited = task.kind === 'limited';
  const counterPct =
    allowCounter && counterTarget > 0
      ? Math.min(100, Math.round((counterValue / counterTarget) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`${task.title} 任务操作`}
      onClick={onClose}
    >
      <div
        className="tactical-card w-full max-w-lg rounded-t-2xl border-b-0 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[var(--border-subtle)]" />

        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <TaskIconBadge icon={task.icon} title={task.title} size="sm" />
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-[var(--text-primary)]">
                {task.title}
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭任务操作面板"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3 px-4 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {allowCounter && (
            <div
              aria-label={`${task.title} 计次控制`}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3"
            >
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={counterValue <= 0}
                  onClick={() => onAdjustCounter(task.id, -1)}
                  aria-label={`减少 ${task.title} 计数`}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition hover:border-[var(--border-accent)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Minus className="h-5 w-5" aria-hidden="true" />
                </button>

                <div className="min-w-0 flex-1 text-center">
                  <div
                    className={`font-mono text-lg font-extrabold tabular-nums ${
                      completed
                        ? 'text-emerald-600 dark:text-emerald-300'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {counterValue} / {counterTarget}
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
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
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)] transition hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Plus className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(task);
            }}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-4 text-sm font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-accent)] hover:text-[var(--accent-cyan)]"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            <span>编辑任务</span>
          </button>

          {confirmingDelete ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="flex h-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 text-sm font-semibold text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = task.id;
                  onClose();
                  onDelete(targetId);
                }}
                className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-rose)] px-3 text-sm font-bold text-white transition hover:brightness-110"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>再次点击确认删除</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--accent-rose)]/35 bg-[var(--accent-rose-soft)] px-4 text-sm font-semibold text-[var(--accent-rose)] transition hover:brightness-110"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>删除任务</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
