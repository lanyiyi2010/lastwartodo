import { ArrowDown, ArrowUp, FolderInput, Hash, ListChecks, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { SubtaskDraft, TaskCompletionMode } from '../domain/types';

export interface SubtaskEditorDraft extends SubtaskDraft {
  localKey: string;
  targetCountInput: string;
}

export interface AbsorbableTaskOption {
  id: string;
  title: string;
  notes?: string;
  completionMode: TaskCompletionMode;
  progressLabel: string;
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

export function createConvertedSubtaskEditorDraft(
  source: {
    title: string;
    notes?: string;
    completionMode: TaskCompletionMode;
  },
  progress: {
    completed: boolean;
    counterValue: number;
  },
): SubtaskEditorDraft {
  return {
    localKey: createLocalKey(),
    title: source.title,
    notes: source.notes ?? '',
    completionMode:
      source.completionMode.type === 'counter'
        ? { type: 'counter', targetCount: source.completionMode.targetCount }
        : { type: 'checkbox' },
    targetCountInput:
      source.completionMode.type === 'counter'
        ? String(source.completionMode.targetCount)
        : '5',
    seedProgress:
      source.completionMode.type === 'counter'
        ? {
            completed: progress.completed,
            counterValue: progress.counterValue,
          }
        : {
            completed: progress.completed,
          },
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

export function resolveModalCompletionAndSubtasks(
  subtaskDrafts: readonly SubtaskEditorDraft[],
  selectedAbsorbTaskIds: readonly string[],
  completionType: 'checkbox' | 'counter',
  targetCountInput: string,
):
  | {
      ok: true;
      completionMode: TaskCompletionMode;
      subtasks: SubtaskDraft[];
    }
  | { ok: false; error: string } {
  const hasDraftSubtasks = subtaskDrafts.length > 0;
  const willHaveSubtasks = hasDraftSubtasks || selectedAbsorbTaskIds.length > 0;

  if (hasDraftSubtasks) {
    const validation = validateAndNormalizeSubtaskDrafts(subtaskDrafts);
    if (!validation.ok) {
      return validation;
    }
    return {
      ok: true,
      completionMode: { type: 'checkbox' },
      subtasks: validation.subtasks,
    };
  }

  if (willHaveSubtasks) {
    return {
      ok: true,
      completionMode: { type: 'checkbox' },
      subtasks: [],
    };
  }

  if (completionType === 'counter') {
    const parsedTarget = Number.parseInt(targetCountInput, 10);
    if (!Number.isInteger(parsedTarget) || parsedTarget < 1 || parsedTarget > 999) {
      return {
        ok: false,
        error: '计次任务目标次数必须为 1 ~ 999 之间的整数。',
      };
    }
    return {
      ok: true,
      completionMode: { type: 'counter', targetCount: parsedTarget },
      subtasks: [],
    };
  }

  return {
    ok: true,
    completionMode: { type: 'checkbox' },
    subtasks: [],
  };
}

export interface SubtaskEditorSectionProps {
  subtasks: SubtaskEditorDraft[];
  onChange: (next: SubtaskEditorDraft[]) => void;
  accent?: 'cyan' | 'amber';
  canConvertCurrentTask?: boolean;
  onConvertCurrentTask?: () => void;
  absorbableTasks?: AbsorbableTaskOption[];
  selectedAbsorbTaskIds?: string[];
  onToggleAbsorbTask?: (taskId: string) => void;
}

export function SubtaskEditorSection({
  subtasks,
  onChange,
  accent = 'cyan',
  canConvertCurrentTask = false,
  onConvertCurrentTask,
  absorbableTasks,
  selectedAbsorbTaskIds = [],
  onToggleAbsorbTask,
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
  const accentCheckClass = isAmber
    ? 'accent-[var(--accent-amber)]'
    : 'accent-[var(--accent-cyan)]';
  const activeCardClass = isAmber
    ? 'border-[var(--accent-amber)]/60 bg-[var(--accent-amber-soft)]/30'
    : 'border-[var(--accent-cyan)]/60 bg-[var(--accent-cyan-soft)]/30';
  const selectedAbsorbSet = new Set(selectedAbsorbTaskIds);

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

        <div className="flex flex-wrap items-center gap-1.5">
          {canConvertCurrentTask && onConvertCurrentTask && (
            <button
              type="button"
              onClick={onConvertCurrentTask}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-accent)] hover:brightness-110"
            >
              <Sparkles className={`h-3.5 w-3.5 ${accentTextClass}`} aria-hidden="true" />
              <span>将当前任务转为首条子任务</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleAdd}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition hover:brightness-110 ${addBtnClass}`}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>添加子任务</span>
          </button>
        </div>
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

      {absorbableTasks && absorbableTasks.length > 0 && onToggleAbsorbTask && (
        <div
          role="group"
          aria-label="吸纳已有任务为子任务"
          className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <FolderInput className={`h-3.5 w-3.5 ${accentTextClass}`} aria-hidden="true" />
              <span>吸纳已有任务为子任务</span>
            </span>
            {selectedAbsorbTaskIds.length > 0 && (
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                已选 {selectedAbsorbTaskIds.length} 项（保存后合并并删除原任务）
              </span>
            )}
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            勾选同类型且尚无子任务的扁平任务，保存时将保留其当前进度转为子任务，并移除原独立任务。
          </p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {absorbableTasks.map((option) => {
              const checked = selectedAbsorbSet.has(option.id);
              return (
                <label
                  key={option.id}
                  className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 transition ${
                    checked
                      ? activeCardClass
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] hover:border-[var(--border-accent)]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleAbsorbTask(option.id)}
                    aria-label={`吸纳 ${option.title}`}
                    className={`mt-0.5 h-4 w-4 shrink-0 cursor-pointer ${accentCheckClass}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                        {option.title}
                      </span>
                      <span className="shrink-0 rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                        {option.progressLabel}
                      </span>
                    </div>
                    {option.notes && (
                      <p className="mt-0.5 truncate text-[10px] text-[var(--text-muted)]">
                        {option.notes}
                      </p>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export interface TaskCompletionModeSectionProps {
  completionType: 'checkbox' | 'counter';
  onChangeCompletionType: (next: 'checkbox' | 'counter') => void;
  targetCountInput: string;
  onChangeTargetCountInput: (next: string) => void;
  subtaskCount: number;
  targetInputId: string;
  accent?: 'cyan' | 'amber';
  counterPresets?: readonly number[];
}

export function TaskCompletionModeSection({
  completionType,
  onChangeCompletionType,
  targetCountInput,
  onChangeTargetCountInput,
  subtaskCount,
  targetInputId,
  accent = 'cyan',
  counterPresets = [2, 4, 5, 10],
}: TaskCompletionModeSectionProps) {
  const isAmber = accent === 'amber';
  const accentTextClass = isAmber
    ? 'text-[var(--accent-amber)]'
    : 'text-[var(--accent-cyan)]';
  const activeModeBtnClass = isAmber
    ? 'bg-[var(--accent-amber)] font-semibold text-slate-950'
    : 'bg-[var(--accent-cyan)] font-semibold text-slate-950';
  const noticeClass = isAmber
    ? 'border-[var(--accent-amber)]/35 bg-[var(--accent-amber-soft)]/50'
    : 'border-[var(--border-accent)]/40 bg-[var(--accent-cyan-soft)]/50';
  const inputFocusClass = isAmber
    ? 'focus:border-[var(--accent-amber)]'
    : 'focus:border-[var(--accent-cyan)]';
  const activePresetClass = isAmber
    ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
    : 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]';

  return (
    <div className="tactical-card-elevated rounded-xl p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
          <Hash className={`h-3.5 w-3.5 ${accentTextClass}`} aria-hidden="true" />
          <span>完成方式</span>
        </span>
        {subtaskCount === 0 && (
          <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
            <button
              type="button"
              aria-pressed={completionType === 'checkbox'}
              onClick={() => onChangeCompletionType('checkbox')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                completionType === 'checkbox'
                  ? activeModeBtnClass
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              勾选模式
            </button>
            <button
              type="button"
              aria-pressed={completionType === 'counter'}
              onClick={() => onChangeCompletionType('counter')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                completionType === 'counter'
                  ? activeModeBtnClass
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              计次模式
            </button>
          </div>
        )}
      </div>

      {subtaskCount > 0 ? (
        <p className={`mt-2 rounded-lg border px-3 py-2 text-xs text-[var(--text-primary)] ${noticeClass}`}>
          当前任务包含 {subtaskCount} 项子任务，主任务完成状态由全部子任务自动推导（已隐藏主任务独立完成方式）。
        </p>
      ) : (
        completionType === 'counter' && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <label
              htmlFor={targetInputId}
              className="text-xs font-medium text-[var(--text-secondary)]"
            >
              目标次数
            </label>
            <input
              id={targetInputId}
              type="number"
              min={1}
              max={999}
              value={targetCountInput}
              onChange={(event) => onChangeTargetCountInput(event.target.value)}
              className={`w-24 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-sm text-[var(--text-primary)] focus:outline-none ${inputFocusClass}`}
            />
            <div className="flex items-center gap-1.5">
              {counterPresets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChangeTargetCountInput(String(preset))}
                  className={`rounded-md border px-2 py-1 font-mono text-xs transition ${
                    targetCountInput === String(preset)
                      ? activePresetClass
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {preset}/{preset}
                </button>
              ))}
            </div>
          </div>
        )
      )}
    </div>
  );
}
