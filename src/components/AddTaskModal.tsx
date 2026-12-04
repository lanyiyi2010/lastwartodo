import {
  Database,
  Flame,
  Layers,
  Plus,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import type { RecurringTaskDraft } from '../domain/types';
import { AppModal } from './AppModal';
import type { TemplateImportTab } from './TemplateImportModal';

export interface AddTaskModalProps {
  open: boolean;
  taskPoolCount: number;
  customTemplatesCount: number;
  onAddQuickDailyTask: (draft: RecurringTaskDraft) => void;
  onOpenCreateRecurring: () => void;
  onOpenCreateLimited: () => void;
  onOpenTemplateImport: (tab?: TemplateImportTab) => void;
  onOpenTaskPoolManager: () => void;
  onClose: () => void;
}

export function AddTaskModal({
  open,
  taskPoolCount,
  customTemplatesCount,
  onAddQuickDailyTask,
  onOpenCreateRecurring,
  onOpenCreateLimited,
  onOpenTemplateImport,
  onOpenTaskPoolManager,
  onClose,
}: AddTaskModalProps) {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) {
      setTitle('');
      setNotes('');
    }
  }, [open]);

  const handleQuickAddSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      return;
    }
    onAddQuickDailyTask({
      title: trimmed,
      notes: notes.trim() || undefined,
    });
    setTitle('');
    setNotes('');
    onClose();
  };

  return (
    <AppModal
      open={open}
      title="新增任务"
      subtitle="快速添加每日任务，或创建周期/计次/限时活动任务及批量导入模板"
      icon={
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]">
          <Plus className="h-5 w-5" aria-hidden="true" />
        </div>
      }
      maxWidthClass="max-w-2xl"
      closeLabel="关闭新增任务"
      onClose={onClose}
    >
      <div className="space-y-5">
        {/* Quick Daily Task Form */}
        <form
          onSubmit={handleQuickAddSubmit}
          aria-label="快速新增每日任务"
          className="tactical-card-elevated space-y-3 rounded-xl p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold tracking-wide text-[var(--text-primary)]">
              快速添加每日 Recurring Task
            </h3>
            <span className="text-[11px] text-[var(--text-muted)]">
              默认每日重置 · 自动加入公共任务池
            </span>
          </div>

          <div className="space-y-2.5">
            <div>
              <label
                htmlFor="new-task-title"
                className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
              >
                任务标题
              </label>
              <input
                id="new-task-title"
                type="text"
                autoFocus
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="快速添加每日任务（如 Secret Tasks、Truck Dispatch）"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="new-task-notes"
                className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
              >
                任务备注（可选）
              </label>
              <input
                id="new-task-notes"
                type="text"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="可选备注（如：优先刷金、留给 VS 日）"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={!title.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-cyan)] px-4 py-2 text-sm font-semibold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>新增每日任务</span>
            </button>
          </div>
        </form>

        {/* Advanced Creation & Batch Import Actions */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold tracking-wide text-[var(--text-secondary)]">
            高级创建与批量导入
          </h3>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCreateRecurring();
              }}
              className="flex items-start gap-3 rounded-xl border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)]/70 p-3.5 text-left transition hover:brightness-110"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-surface)] text-[var(--accent-cyan)]">
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  新建周期 / 计次任务
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  自定义循环周期、目标次数、每日时段窗口与图标分类
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCreateLimited();
              }}
              className="flex items-start gap-3 rounded-xl border border-[var(--accent-amber)]/45 bg-[var(--accent-amber-soft)]/70 p-3.5 text-left transition hover:brightness-110"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-surface)] text-[var(--accent-amber)]">
                <Flame className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  新建限时活动任务
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  带截止倒计时的限时任务，未完成时置顶提醒
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTemplateImport('presets');
              }}
              className="flex items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3.5 text-left transition hover:border-[var(--border-accent)]"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-surface)] text-[var(--accent-cyan)]">
                <Layers className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                  <span>导入模板 / 任务池</span>
                  {customTemplatesCount > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--accent-cyan-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--accent-cyan)]">
                      <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                      {customTemplatesCount}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  导入内置 Last War 预设包、自定义模板或从公共任务池批量勾选
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTaskPoolManager();
              }}
              aria-label="管理 Task Pool"
              className="flex items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3.5 text-left transition hover:border-[var(--border-accent)]"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-surface)] text-[var(--accent-emerald)]">
                <Database className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                  <span>管理任务池</span>
                  <span className="rounded-full bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-cyan)]">
                    {taskPoolCount}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  查看、编辑或跨角色复用公共 Task Pool 中的历史任务
                </p>
              </div>
            </button>
          </div>
        </div>
      </div>
    </AppModal>
  );
}
