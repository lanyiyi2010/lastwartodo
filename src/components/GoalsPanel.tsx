import {
  Archive,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Edit3,
  Flag,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { type FormEvent, useId, useMemo, useState } from 'react';
import {
  GOAL_STAR_STEP,
  adjustGoalNumericProgress,
  adjustGoalStarProgress,
  calculateGoalProgressPercentage,
  formatGoalProgressSummary,
  getGoalCategoryDefinition,
  isGoalsPanelCollapsed,
  partitionProfileGoals,
  setGoalNumericProgress,
  setGoalStarProgress,
} from '../domain/goals';
import type { Goal, GoalDraft, GoalProgress, Profile } from '../domain/types';
import type { AvatarCompressorFn } from '../env/types';
import { GoalIconBadge } from './GoalIconBadge';
import { GoalModal } from './GoalModal';

interface GoalsPanelProps {
  profile: Profile;
  compressAvatar: AvatarCompressorFn;
  inModal?: boolean;
  onToggleCollapsed?: () => void;
  onAddGoal: (draft: GoalDraft) => void;
  onUpdateGoal: (goalId: string, draft: GoalDraft) => void;
  onUpdateGoalProgress: (goalId: string, progress: GoalProgress) => void;
  onToggleGoalCompleted: (goalId: string) => void;
  onDeleteGoal: (goalId: string) => void;
}

function StarGlyph({
  fill,
  clipId,
}: {
  fill: 'full' | 'half' | 'empty';
  clipId: string;
}) {
  const starPath =
    'M12 2.5l2.85 5.77 6.37.93-4.61 4.49 1.09 6.34L12 17.04l-5.7 2.99 1.09-6.34L2.78 9.2l6.37-.93L12 2.5z';

  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      aria-hidden="true"
    >
      {fill === 'half' && (
        <defs>
          <clipPath id={clipId}>
            <rect x="0" y="0" width="12" height="24" />
          </clipPath>
        </defs>
      )}
      <path
        d={starPath}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        className="text-amber-500/40 dark:text-amber-400/35"
      />
      {fill === 'full' && (
        <path
          d={starPath}
          fill="currentColor"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinejoin="round"
          className="text-amber-500 dark:text-amber-400"
        />
      )}
      {fill === 'half' && (
        <path
          d={starPath}
          fill="currentColor"
          clipPath={`url(#${clipId})`}
          className="text-amber-500 dark:text-amber-400"
        />
      )}
    </svg>
  );
}

interface GoalCardProps {
  goal: Goal;
  onEdit: (goal: Goal) => void;
  onUpdateProgress: (goalId: string, progress: GoalProgress) => void;
  onToggleCompleted: (goalId: string) => void;
  onDelete: (goalId: string) => void;
}

function GoalCard({
  goal,
  onEdit,
  onUpdateProgress,
  onToggleCompleted,
  onDelete,
}: GoalCardProps) {
  const baseId = useId();
  const categoryDef = getGoalCategoryDefinition(goal.category);
  const progressPercentage = calculateGoalProgressPercentage(goal.progress);

  const [editingNumeric, setEditingNumeric] = useState(false);
  const [numericDraft, setNumericDraft] = useState(
    goal.progress.mode === 'numeric' ? String(goal.progress.current) : '0',
  );

  const openInlineNumericEdit = () => {
    if (goal.progress.mode !== 'numeric') {
      return;
    }
    setNumericDraft(String(goal.progress.current));
    setEditingNumeric(true);
  };

  const commitInlineNumericEdit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (goal.progress.mode !== 'numeric') {
      return;
    }
    const parsed = Number(numericDraft);
    if (Number.isFinite(parsed)) {
      onUpdateProgress(goal.id, setGoalNumericProgress(goal.progress, parsed));
    }
    setEditingNumeric(false);
  };

  return (
    <article
      className={`tactical-card-elevated rounded-xl p-3.5 transition ${
        goal.completed ? 'opacity-85' : 'hover:border-[var(--border-accent)]'
      }`}
    >
      <div className="flex items-start gap-3">
        <GoalIconBadge icon={goal.icon} title={goal.title} size="md" />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3
                  className={`truncate text-sm font-bold ${
                    goal.completed
                      ? 'text-[var(--text-secondary)] line-through'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {goal.title}
                </h3>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${categoryDef.badgeClass}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${categoryDef.dotClass}`}
                    aria-hidden="true"
                  />
                  <span>{categoryDef.label}</span>
                </span>
                {goal.completed && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    <span>已达成</span>
                  </span>
                )}
              </div>

              {goal.targetDate && (
                <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                  <Calendar className="h-3 w-3" aria-hidden="true" />
                  <span>目标日 {goal.targetDate}</span>
                </div>
              )}
            </div>

            {/* Card Actions */}
            <div className="flex shrink-0 items-center gap-1">
              {goal.completed ? (
                <button
                  type="button"
                  aria-label={`重新打开 ${goal.title}`}
                  title="重新打开为进行中 Goal"
                  onClick={() => onToggleCompleted(goal.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--accent-cyan)] transition hover:brightness-110"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>重新打开</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    aria-label={`完成并归档 ${goal.title}`}
                    title="标记完成并归档"
                    onClick={() => onToggleCompleted(goal.id)}
                    className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--accent-emerald-soft)] hover:text-[var(--accent-emerald)]"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`编辑 ${goal.title}`}
                    title="编辑 Goal"
                    onClick={() => onEdit(goal)}
                    className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--accent-cyan)]"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                </>
              )}
              <button
                type="button"
                aria-label={`删除 ${goal.title}`}
                title="删除 Goal"
                onClick={() => onDelete(goal.id)}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--accent-rose-soft)] hover:text-[var(--accent-rose)]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {goal.notes && (
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              {goal.notes}
            </p>
          )}

          {/* Progress Area */}
          <div className="mt-3">
            {goal.progress.mode === 'none' && (
              <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                <Flag className="h-3 w-3" aria-hidden="true" />
                <span>无数值进度</span>
              </span>
            )}

            {goal.progress.mode === 'numeric' && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold tabular-nums text-[var(--text-primary)]">
                      {formatGoalProgressSummary(goal.progress)}
                    </span>
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--accent-cyan)]">
                      {progressPercentage ?? 0}%
                    </span>
                  </div>

                  {!goal.completed && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`减少 ${goal.title} 数值`}
                        disabled={goal.progress.current <= 0}
                        onClick={() => {
                          if (goal.progress.mode === 'numeric') {
                            onUpdateProgress(
                              goal.id,
                              adjustGoalNumericProgress(goal.progress, -1),
                            );
                          }
                        }}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)] disabled:opacity-40"
                      >
                        <Minus className="h-3 w-3" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        aria-label={`增加 ${goal.title} 数值`}
                        disabled={goal.progress.current >= goal.progress.target}
                        onClick={() => {
                          if (goal.progress.mode === 'numeric') {
                            onUpdateProgress(
                              goal.id,
                              adjustGoalNumericProgress(goal.progress, 1),
                            );
                          }
                        }}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--accent-cyan)] disabled:opacity-40"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        aria-label={`快速修改 ${goal.title} 数值`}
                        title="直接输入当前数值"
                        onClick={openInlineNumericEdit}
                        className="inline-flex h-6 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--accent-cyan)]"
                      >
                        <Edit3 className="h-3 w-3" aria-hidden="true" />
                        <span>改值</span>
                      </button>
                    </div>
                  )}
                </div>

                {editingNumeric && !goal.completed && (
                  <form
                    onSubmit={commitInlineNumericEdit}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="number"
                      aria-label={`${goal.title} 当前数值`}
                      min={0}
                      max={goal.progress.target}
                      value={numericDraft}
                      onChange={(event) => setNumericDraft(event.target.value)}
                      className="w-24 rounded-md border border-[var(--accent-cyan)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-xs text-[var(--text-primary)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label={`确认修改 ${goal.title} 数值`}
                      className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-cyan)] px-2 py-1 text-[11px] font-bold text-slate-950"
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      <span>确定</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingNumeric(false)}
                      className="rounded-md border border-[var(--border-subtle)] px-2 py-1 text-[11px] text-[var(--text-muted)]"
                    >
                      取消
                    </button>
                  </form>
                )}

                <div
                  role="progressbar"
                  aria-label={`${goal.title} 进度`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progressPercentage ?? 0}
                  className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      (progressPercentage ?? 0) >= 100
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                        : 'bg-gradient-to-r from-cyan-500 to-sky-400'
                    }`}
                    style={{ width: `${progressPercentage ?? 0}%` }}
                  />
                </div>
              </div>
            )}

            {goal.progress.mode === 'stars' && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div
                    className="flex items-center gap-0.5"
                    aria-label={`${goal.title} 星级展示`}
                  >
                    {Array.from(
                      { length: goal.progress.targetStars },
                      (_, idx) => {
                        const starNumber = idx + 1;
                        const current = goal.progress.mode === 'stars' ? goal.progress.currentStars : 0;
                        const fill: 'full' | 'half' | 'empty' =
                          current >= starNumber
                            ? 'full'
                            : current >= starNumber - 0.5
                              ? 'half'
                              : 'empty';

                        if (goal.completed) {
                          return (
                            <span key={starNumber} className="inline-flex">
                              <StarGlyph
                                fill={fill}
                                clipId={`${baseId}-star-${starNumber}`}
                              />
                            </span>
                          );
                        }

                        return (
                          <button
                            key={starNumber}
                            type="button"
                            aria-label={`设置 ${goal.title} 为 ${starNumber} 星`}
                            onClick={() => {
                              if (goal.progress.mode !== 'stars') {
                                return;
                              }
                              // Clicking current full star toggles down to half-star; otherwise sets full star
                              const nextStars =
                                goal.progress.currentStars === starNumber
                                  ? starNumber - 0.5
                                  : starNumber;
                              onUpdateProgress(
                                goal.id,
                                setGoalStarProgress(goal.progress, nextStars),
                              );
                            }}
                            className="rounded p-0.5 transition hover:scale-110"
                          >
                            <StarGlyph
                              fill={fill}
                              clipId={`${baseId}-star-${starNumber}`}
                            />
                          </button>
                        );
                      },
                    )}
                  </div>
                  <span className="font-mono text-xs font-bold tabular-nums text-[var(--accent-amber)]">
                    {formatGoalProgressSummary(goal.progress)}
                  </span>
                </div>

                {!goal.completed && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`减少 ${goal.title} 星级`}
                      disabled={goal.progress.currentStars <= 0}
                      onClick={() => {
                        if (goal.progress.mode === 'stars') {
                          onUpdateProgress(
                            goal.id,
                            adjustGoalStarProgress(goal.progress, -GOAL_STAR_STEP),
                          );
                        }
                      }}
                      className="inline-flex h-6 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)] disabled:opacity-40"
                    >
                      -0.5★
                    </button>
                    <button
                      type="button"
                      aria-label={`增加 ${goal.title} 星级`}
                      disabled={
                        goal.progress.currentStars >= goal.progress.targetStars
                      }
                      onClick={() => {
                        if (goal.progress.mode === 'stars') {
                          onUpdateProgress(
                            goal.id,
                            adjustGoalStarProgress(goal.progress, GOAL_STAR_STEP),
                          );
                        }
                      }}
                      className="inline-flex h-6 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)] disabled:opacity-40"
                    >
                      +0.5★
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

export function GoalsPanel({
  profile,
  compressAvatar,
  inModal = false,
  onToggleCollapsed,
  onAddGoal,
  onUpdateGoal,
  onUpdateGoalProgress,
  onToggleGoalCompleted,
  onDeleteGoal,
}: GoalsPanelProps) {
  const isCollapsed = inModal ? false : isGoalsPanelCollapsed(profile);
  const [showArchived, setShowArchived] = useState(false);
  const [modalState, setModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    goalId: string | null;
  }>({
    open: false,
    mode: 'create',
    goalId: null,
  });

  const { active: activeGoals, completed: completedGoals } = useMemo(
    () => partitionProfileGoals(profile.goals),
    [profile.goals],
  );

  const editingGoal =
    modalState.mode === 'edit' && modalState.goalId
      ? profile.goals.find((goal) => goal.id === modalState.goalId) ?? null
      : null;

  return (
    <section
      aria-label="长期大目标 Goals"
      className={
        inModal
          ? 'space-y-4'
          : 'tactical-card overflow-hidden rounded-2xl shadow-sm transition-all duration-200'
      }
    >
      {/* Compact Summary Strip (only shown outside Modal) */}
      {!inModal && (
        <button
          type="button"
          aria-expanded={!isCollapsed}
          onClick={onToggleCollapsed}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-[var(--bg-surface-hover)]/60 sm:px-5"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]">
              <Flag className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="text-sm font-bold tracking-wide text-[var(--text-primary)]">
                长期大目标 · Goals
              </span>
              <span className="rounded-full border border-[var(--accent-amber)]/35 bg-[var(--accent-amber-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--accent-amber)]">
                {activeGoals.length} 个进行中
              </span>
              {completedGoals.length > 0 && (
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-emerald-700 dark:text-emerald-300">
                  已归档 {completedGoals.length}
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="hidden sm:inline">
              {isCollapsed ? '点击展开' : '收起面板'}
            </span>
            {isCollapsed ? (
              <ChevronRight className="h-4 w-4 transition-transform" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 transition-transform" aria-hidden="true" />
            )}
          </div>
        </button>
      )}

      {/* Expandable Body */}
      {!isCollapsed && (
        <div
          className={
            inModal
              ? 'space-y-4'
              : 'space-y-4 border-t border-[var(--border-subtle)] px-4 py-4 sm:px-5'
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--text-muted)]">
              独立追踪英雄升星、建筑/科技/装备长期养成目标，不计入每日进度条
            </p>
            <button
              type="button"
              onClick={() =>
                setModalState({ open: true, mode: 'create', goalId: null })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-amber)] px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>新增 Goal</span>
            </button>
          </div>

          {activeGoals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/50 px-4 py-6 text-center">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                当前 Profile 暂无进行中的长期 Goal
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                例如：将 Adam 升至 5★、攒满 T10 科技金币、总部升至 30 级
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {activeGoals.map((goal) => (
                <GoalCard
                  key={goal.id}
                  goal={goal}
                  onEdit={(target) =>
                    setModalState({
                      open: true,
                      mode: 'edit',
                      goalId: target.id,
                    })
                  }
                  onUpdateProgress={onUpdateGoalProgress}
                  onToggleCompleted={onToggleGoalCompleted}
                  onDelete={onDeleteGoal}
                />
              ))}
            </div>
          )}

          {/* Completed / Archived Goals History Drawer */}
          {completedGoals.length > 0 && (
            <div className="border-t border-[var(--border-subtle)] pt-3">
              <button
                type="button"
                aria-expanded={showArchived}
                onClick={() => setShowArchived((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <Archive className="h-3.5 w-3.5 text-[var(--accent-emerald)]" aria-hidden="true" />
                <span>
                  {showArchived
                    ? `收起已归档 (${completedGoals.length})`
                    : `查看已归档 (${completedGoals.length})`}
                </span>
                {showArchived ? (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>

              {showArchived && (
                <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {completedGoals.map((goal) => (
                    <GoalCard
                      key={goal.id}
                      goal={goal}
                      onEdit={(target) =>
                        setModalState({
                          open: true,
                          mode: 'edit',
                          goalId: target.id,
                        })
                      }
                      onUpdateProgress={onUpdateGoalProgress}
                      onToggleCompleted={onToggleGoalCompleted}
                      onDelete={onDeleteGoal}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <GoalModal
        open={modalState.open}
        mode={modalState.mode}
        initialGoal={editingGoal}
        compressAvatar={compressAvatar}
        onSubmit={(draft) => {
          if (modalState.mode === 'edit' && modalState.goalId) {
            onUpdateGoal(modalState.goalId, draft);
          } else {
            onAddGoal(draft);
          }
        }}
        onClose={() =>
          setModalState({ open: false, mode: 'create', goalId: null })
        }
      />
    </section>
  );
}
