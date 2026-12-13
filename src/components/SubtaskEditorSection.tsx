import { ArrowDown, ArrowUp, ListChecks, Plus, Trash2 } from 'lucide-react';
import type { SubtaskDraft, TaskCompletionMode } from '../domain/types';

export interface SubtaskEditorDraft extends SubtaskDraft {
  localKey: string;
  targetCountInput: string;
}

let nextSubtaskKeySeq = 1;

function createLocalKey(): string {
  const seq = nextSubtaskKeySeq++;
  return `sub-editor-${seq}`;
}

export function createEmptySubtaskEditorDraft(): SubtaskEditorDraft {
  return {
    localKey: createLocalKey(),
    title: '',
    notes: '',
    completionMode: { type: 'checkbox' },
    targetCountInput: '5',
  };
}

export function toSubtaskEditorDrafts(
  subtasks?: readonly {
    id: string;
    title: string;
    notes?: string;
    completionMode: TaskCompletionMode;
  }[],
): SubtaskEditorDraft[] {
  if (!subtasks || subtasks.length === 0) {
    return [];
  }
  return subtasks.map((sub) => ({
    localKey: createLocalKey(),
    id: sub.id,
    title: sub.title,
    notes: sub.notes ?? '',
    completionMode:
      sub.completionMode.type === 'counter'
        ? { type: 'counter', targetCount: sub.completionMode.targetCount }
        : { type: 'checkbox' },
    targetCountInput:
      sub.completionMode.type === 'counter' ? String(sub.completionMode.targetCount) : '5',
  }));
}

export function validateAndNormalizeSubtaskDrafts(
  drafts: readonly SubtaskEditorDraft[],
): { ok: true; subtasks: SubtaskDraft[] } | { ok: false; error: string } {
  const subtasks: SubtaskDraft[] = [];
  for (let i = 0; i < drafts.length; i += 1) {
    const draft = drafts[i];
    const indexLabel = i + 1;
    const trimmedTitle = draft.title.trim();
    if (!trimmedTitle) {
      return {
        ok: false,
        error: `第 ${indexLabel} 项子任务标题不能为空。`,
      };
    }

    let completionMode: TaskCompletionMode;
    if (draft.completionMode.type === 'counter') {
      const trimmedTarget = draft.targetCountInput.trim();
      if (!/^\d+$/.test(trimmedTarget)) {
        return {
          ok: false,
          error: `第 ${indexLabel} 项子任务的目标次数必须为 1 ~ 999 之间的整数。`,
        };
      }
      const parsedTarget = Number.parseInt(trimmedTarget, 10);
      if (!Number.isInteger(parsedTarget) || parsedTarget < 1 || parsedTarget > 999) {
        return {
          ok: false,
          error: `第 ${indexLabel} 项子任务的目标次数必须为 1 ~ 999 之间的整数。`,
        };
      }
      completionMode = { type: 'counter', targetCount: parsedTarget };
    } else {
      completionMode = { type: 'checkbox' };
    }

    const trimmedNotes = draft.notes?.trim() ?? '';
    subtasks.push({
      ...(draft.id ? { id: draft.id } : {}),
      title: trimmedTitle,
      ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      completionMode,
      ...(draft.seedProgress ? { seedProgress: draft.seedProgress } : {}),
    });
  }
  return { ok: true, subtasks };
}

export interface SubtaskEditorSectionProps {
  subtasks: SubtaskEditorDraft[];
  onChange: (next: SubtaskEditorDraft[]) => void;
  accent?: 'cyan' | 'amber';
}

export function SubtaskEditorSection({
  subtasks,
  onChange,
  accent = 'cyan',
}: SubtaskEditorSectionProps) {
  const isAmber = accent === 'amber';
  const accentTextClass = isAmber
    ? 'text-[var(--accent-amber)]'
    : 'text-[var(--accent-cyan)]';
  const accentFocusClass = isAmber
    ? 'focus:border-[var(--accent-amber)]'
    : 'focus:border-[var(--accent-cyan)]';
  const activeModeBtnClass = isAmber
    ? 'bg-[var(--accent-amber)] font-semibold text-slate-950'
    : 'bg-[var(--accent-cyan)] font-semibold text-slate-950';
  const addBtnClass = isAmber
    ? 'border-[var(--accent-amber)]/45 bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
    : 'border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]';

  const handleAdd = () => {
    onChange([...subtasks, createEmptySubtaskEditorDraft()]);
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= subtasks.length) {
      return;
    }
    const next = subtasks.slice();
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    onChange(next);
  };

  const handleDelete = (index: number) => {
    onChange(subtasks.filter((_, idx) => idx !== index));
  };

  const handlePatch = (index: number, patch: Partial<SubtaskEditorDraft>) => {
    onChange(
      subtasks.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    );
  };

  return (
    <div className="tactical-card-elevated space-y-3 rounded-xl p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <ListChecks className={`h-3.5 w-3.5 ${accentTextClass}`} aria-hidden="true" />
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            子任务（可选）
          </span>
          {subtasks.length > 0 && (
            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
              {subtasks.length} 项
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleAdd}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition hover:brightness-110 ${addBtnClass}`}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>添加子任务</span>
        </button>
      </div>

      {subtasks.length === 0 ? (
        <p className="text-[11px] text-[var(--text-muted)]">
          可为一个主任务添加多个子任务（如发送、协助、掠夺），统一共享主任务的排期、分类与暂停开关。
        </p>
      ) : (
        <div className="space-y-2.5">
          {subtasks.map((sub, index) => {
            const idx = index + 1;
            const isCounter = sub.completionMode.type === 'counter';
            const titleId = `subtask-title-${sub.localKey}`;
            const notesId = `subtask-notes-${sub.localKey}`;
            const targetId = `subtask-target-${sub.localKey}`;

            return (
              <div
                key={sub.localKey}
                role="group"
                aria-label={`子任务 ${idx}`}
                className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-[var(--text-secondary)]">
                    子任务 #{idx}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => handleMove(index, -1)}
                      aria-label={`上移子任务 ${idx}`}
                      title="上移"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={index === subtasks.length - 1}
                      onClick={() => handleMove(index, 1)}
                      aria-label={`下移子任务 ${idx}`}
                      title="下移"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(index)}
                      aria-label={`删除子任务 ${idx}`}
                      title="删除子任务"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] transition hover:border-[var(--accent-rose)]/40 hover:bg-[var(--accent-rose-soft)] hover:text-[var(--accent-rose)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={titleId}
                      className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]"
                    >
                      子任务 {idx} 标题
                    </label>
                    <input
                      id={titleId}
                      type="text"
                      value={sub.title}
                      onChange={(event) =>
                        handlePatch(index, { title: event.target.value })
                      }
                      placeholder="例如：发送秘密任务"
                      className={`w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none ${accentFocusClass}`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={notesId}
                      className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]"
                    >
                      子任务 {idx} 备注
                    </label>
                    <input
                      id={notesId}
                      type="text"
                      value={sub.notes ?? ''}
                      onChange={(event) =>
                        handlePatch(index, { notes: event.target.value })
                      }
                      placeholder="可选备注"
                      className={`w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none ${accentFocusClass}`}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-0.5">
                    <button
                      type="button"
                      aria-label={`子任务 ${idx} 勾选模式`}
                      aria-pressed={!isCounter}
                      onClick={() =>
                        handlePatch(index, { completionMode: { type: 'checkbox' } })
                      }
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                        !isCounter
                          ? activeModeBtnClass
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      勾选模式
                    </button>
                    <button
                      type="button"
                      aria-label={`子任务 ${idx} 计次模式`}
                      aria-pressed={isCounter}
                      onClick={() => {
                        const parsed = Number.parseInt(sub.targetCountInput, 10);
                        const safeTarget =
                          Number.isInteger(parsed) && parsed >= 1 && parsed <= 999
                            ? parsed
                            : 5;
                        handlePatch(index, {
                          completionMode: { type: 'counter', targetCount: safeTarget },
                          targetCountInput:
                            sub.targetCountInput.trim() || String(safeTarget),
                        });
                      }}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                        isCounter
                          ? activeModeBtnClass
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      计次模式
                    </button>
                  </div>

                  {isCounter && (
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor={targetId}
                        className="text-[11px] font-medium text-[var(--text-secondary)]"
                      >
                        子任务 {idx} 目标次数
                      </label>
                      <input
                        id={targetId}
                        type="number"
                        min={1}
                        max={999}
                        value={sub.targetCountInput}
                        onChange={(event) => {
                          const raw = event.target.value;
                          const parsed = Number.parseInt(raw, 10);
                          handlePatch(index, {
                            targetCountInput: raw,
                            completionMode: {
                              type: 'counter',
                              targetCount: Number.isFinite(parsed) ? parsed : 0,
                            },
                          });
                        }}
                        className={`w-20 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2 py-1 font-mono text-xs text-[var(--text-primary)] focus:outline-none ${accentFocusClass}`}
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
