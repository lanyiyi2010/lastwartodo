import {
  Check,
  Clock,
  Flame,
  Hash,
  Image as ImageIcon,
  Link2,
  Shield,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AVATAR_MAX_BYTES,
  AVATAR_MAX_DIMENSION,
  type CompressedAvatarResult,
  isValidAvatarUrl,
} from '../domain/avatar';
import {
  evaluateLimitedDeadline,
  serverDateTimeToUtcIso,
  utcIsoToServerDateTime,
} from '../domain/schedule';
import {
  TACTICAL_BADGES,
  TASK_CATEGORIES,
  TASK_LUCIDE_ICONS,
  createDefaultTaskIcon,
} from '../domain/taskAssets';
import type {
  LimitedTimeTask,
  LimitedTimeTaskDraft,
  TacticalBadgeId,
  TaskCategoryId,
  TaskCompletionMode,
  TaskIcon,
  TaskLucideIconId,
} from '../domain/types';
import type { AvatarCompressorFn } from '../env/types';
import {
  TacticalBadgeSvg,
  TaskIconBadge,
  TaskLucideGlyph,
} from './TaskIconBadge';
import {
  type AbsorbableTaskOption,
  type SubtaskEditorDraft,
  SubtaskEditorSection,
  createConvertedSubtaskEditorDraft,
  resolveModalCompletionAndSubtasks,
  toSubtaskEditorDrafts,
} from './SubtaskEditorSection';

interface LimitedTimeTaskModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialTask?: LimitedTimeTask | null;
  headingOverride?: string;
  now: Date;
  localTimeZone?: string;
  compressAvatar: AvatarCompressorFn;
  currentTaskProgress?: { completed: boolean; counterValue: number };
  absorbableTasks?: AbsorbableTaskOption[];
  onSubmit: (draft: LimitedTimeTaskDraft) => void;
  onClose: () => void;
}

type IconTab = 'tactical' | 'lucide' | 'url' | 'upload';

function formatKilobytes(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function getDefaultDeadlineParts(now: Date, addHours = 24): { date: string; time: string } {
  const futureIso = new Date(now.getTime() + addHours * 3_600_000).toISOString();
  return utcIsoToServerDateTime(futureIso) ?? { date: '2026-06-16', time: '23:59' };
}

export function LimitedTimeTaskModal({
  open,
  mode,
  initialTask = null,
  headingOverride,
  now,
  localTimeZone,
  compressAvatar,
  currentTaskProgress,
  absorbableTasks,
  onSubmit,
  onClose,
}: LimitedTimeTaskModalProps) {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState<TaskCategoryId>('event');
  const [captureToTaskPool, setCaptureToTaskPool] = useState(true);

  // Completion mode
  const [completionType, setCompletionType] = useState<'checkbox' | 'counter'>('checkbox');
  const [targetCountInput, setTargetCountInput] = useState('5');
  const [subtaskDrafts, setSubtaskDrafts] = useState<SubtaskEditorDraft[]>([]);
  const [selectedAbsorbTaskIds, setSelectedAbsorbTaskIds] = useState<string[]>([]);

  // Expiration in Server Time (UTC-2)
  const [deadlineDate, setDeadlineDate] = useState('');
  const [deadlineTime, setDeadlineTime] = useState('23:59');

  // Icon picker state
  const [iconTab, setIconTab] = useState<IconTab>('tactical');
  const [tacticalBadgeId, setTacticalBadgeId] = useState<TacticalBadgeId>('shiny-star');
  const [lucideIconId, setLucideIconId] = useState<TaskLucideIconId>('flame');
  const [urlInput, setUrlInput] = useState('');
  const [uploadedDataUrl, setUploadedDataUrl] = useState('');
  const [uploadMeta, setUploadMeta] = useState<CompressedAvatarResult | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    setFormError(null);
    setUploadError(null);
    setUploadMeta(null);
    setSelectedAbsorbTaskIds([]);

    if (mode === 'edit' && initialTask) {
      setTitle(initialTask.title);
      setNotes(initialTask.notes ?? '');
      setCategory(initialTask.category);

      if (initialTask.completionMode.type === 'counter') {
        setCompletionType('counter');
        setTargetCountInput(String(initialTask.completionMode.targetCount));
      } else {
        setCompletionType('checkbox');
        setTargetCountInput('5');
      }
      setSubtaskDrafts(toSubtaskEditorDrafts(initialTask.subtasks));

      const serverParts =
        utcIsoToServerDateTime(initialTask.deadlineAt) ?? getDefaultDeadlineParts(now, 24);
      setDeadlineDate(serverParts.date);
      setDeadlineTime(serverParts.time);

      if (initialTask.icon.kind === 'tactical') {
        setIconTab('tactical');
        setTacticalBadgeId(initialTask.icon.badgeId);
        setLucideIconId('flame');
        setUrlInput('');
        setUploadedDataUrl('');
      } else if (initialTask.icon.kind === 'lucide') {
        setIconTab('lucide');
        setLucideIconId(initialTask.icon.iconId);
        setTacticalBadgeId('shiny-star');
        setUrlInput('');
        setUploadedDataUrl('');
      } else if (initialTask.icon.kind === 'url') {
        setIconTab('url');
        setUrlInput(initialTask.icon.url);
        setTacticalBadgeId('shiny-star');
        setLucideIconId('flame');
        setUploadedDataUrl('');
      } else {
        setIconTab('upload');
        setUploadedDataUrl(initialTask.icon.dataUrl);
        setTacticalBadgeId('shiny-star');
        setLucideIconId('flame');
        setUrlInput('');
      }
    } else {
      const defaults = getDefaultDeadlineParts(now, 24);
      setTitle('');
      setNotes('');
      setCategory('event');
      setCompletionType('checkbox');
      setTargetCountInput('5');
      setSubtaskDrafts([]);
      setDeadlineDate(defaults.date);
      setDeadlineTime(defaults.time);
      setIconTab('tactical');
      setTacticalBadgeId('shiny-star');
      setLucideIconId('flame');
      setUrlInput('');
      setUploadedDataUrl('');
      setCaptureToTaskPool(true);
    }
    // Intentionally reset form only when modal opens or switches target task
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, initialTask?.id]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const previewIcon: TaskIcon = useMemo(() => {
    if (iconTab === 'lucide') {
      return { kind: 'lucide', iconId: lucideIconId };
    }
    if (iconTab === 'url' && isValidAvatarUrl(urlInput)) {
      return { kind: 'url', url: urlInput.trim() };
    }
    if (iconTab === 'upload' && uploadedDataUrl) {
      return { kind: 'upload', dataUrl: uploadedDataUrl };
    }
    return createDefaultTaskIcon(tacticalBadgeId);
  }, [iconTab, lucideIconId, urlInput, uploadedDataUrl, tacticalBadgeId]);

  const previewDeadlineIso = useMemo(
    () => serverDateTimeToUtcIso(deadlineDate, deadlineTime),
    [deadlineDate, deadlineTime],
  );

  const deadlinePreview = useMemo(() => {
    if (!previewDeadlineIso) {
      return null;
    }
    return evaluateLimitedDeadline(previewDeadlineIso, now, { localTimeZone });
  }, [previewDeadlineIso, now, localTimeZone]);

  if (!open) {
    return null;
  }

  const applyQuickOffsetHours = (hours: number) => {
    const parts = getDefaultDeadlineParts(now, hours);
    setDeadlineDate(parts.date);
    setDeadlineTime(parts.time);
  };

  const handleFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    setUploading(true);
    setUploadError(null);
    setFormError(null);
    try {
      const result = await compressAvatar(file, {
        maxDimension: AVATAR_MAX_DIMENSION,
        maxBytes: AVATAR_MAX_BYTES,
      });
      setUploadedDataUrl(result.dataUrl);
      setUploadMeta(result);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : '图片压缩失败，请更换其他图片重试。',
      );
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('请输入限时活动任务标题。');
      return;
    }

    const resolved = resolveModalCompletionAndSubtasks(
      subtaskDrafts,
      selectedAbsorbTaskIds,
      completionType,
      targetCountInput,
    );
    if (!resolved.ok) {
      setFormError(resolved.error);
      return;
    }
    const { completionMode, subtasks: normalizedSubtasks } = resolved;

    const deadlineIso = serverDateTimeToUtcIso(deadlineDate, deadlineTime);
    if (!deadlineIso) {
      setFormError('请填写有效的截止日期（YYYY-MM-DD）与截止时间（HH:mm）。');
      return;
    }
    if (mode === 'create' && Date.parse(deadlineIso) <= now.getTime()) {
      setFormError('截止时间必须晚于当前服务器时间。');
      return;
    }

    let icon: TaskIcon;
    if (iconTab === 'tactical') {
      icon = { kind: 'tactical', badgeId: tacticalBadgeId };
    } else if (iconTab === 'lucide') {
      icon = { kind: 'lucide', iconId: lucideIconId };
    } else if (iconTab === 'url') {
      if (!isValidAvatarUrl(urlInput)) {
        setFormError('请输入有效的 http:// 或 https:// 图片链接。');
        return;
      }
      icon = { kind: 'url', url: urlInput.trim() };
    } else {
      if (!uploadedDataUrl) {
        setFormError('请先上传一张本地图片作为任务图标。');
        return;
      }
      icon = { kind: 'upload', dataUrl: uploadedDataUrl };
    }

    onSubmit({
      title: trimmedTitle,
      notes: notes.trim() ? notes.trim() : undefined,
      category,
      icon,
      completionMode,
      subtasks: normalizedSubtasks,
      ...(mode === 'edit' && selectedAbsorbTaskIds.length > 0
        ? { absorbTaskIds: selectedAbsorbTaskIds }
        : {}),
      deadlineAt: deadlineIso,
      ...(mode === 'create' ? { captureToTaskPool } : {}),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="limited-task-modal-heading"
      onClick={onClose}
    >
      <div
        className="tactical-card flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border-b-0 shadow-2xl sm:max-h-[92vh] sm:rounded-2xl sm:border-b"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-[var(--border-subtle)] sm:hidden" />

        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <TaskIconBadge
              icon={previewIcon}
              title={title.trim() || '限时活动任务'}
              size="md"
            />
            <div className="min-w-0">
              <h2
                id="limited-task-modal-heading"
                className="flex items-center gap-1.5 text-base font-bold text-[var(--text-primary)]"
              >
                <Flame className="h-4 w-4 shrink-0 text-[var(--accent-amber)]" aria-hidden="true" />
                <span className="truncate">
                  {headingOverride ??
                    (mode === 'edit'
                      ? '编辑限时活动任务'
                      : '新建限时活动任务')}
                </span>
              </h2>
              <p className="truncate text-xs text-[var(--text-muted)]">
                激活期间置顶展示并计入今日进度；完成或过期后自动移入归档抽屉
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭限时任务编辑"
            className="shrink-0 rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-5 sm:py-4"
        >
          {/* Title & Notes */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="limited-task-title-input"
                className="mb-1 block text-xs font-semibold text-[var(--text-primary)]"
              >
                {mode === 'edit' ? '编辑限时任务标题' : '限时任务标题'}
              </label>
              <input
                id="limited-task-title-input"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="例如：节日商店兑换、限时战令冲刺"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="limited-task-notes-input"
                className="mb-1 block text-xs font-semibold text-[var(--text-primary)]"
              >
                任务备注（可选）
              </label>
              <input
                id="limited-task-notes-input"
                type="text"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="例如：优先换 UR 碎片与皮肤券"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
              />
            </div>
          </div>

          {/* Expiration Deadline (Server Time UTC-2) */}
          <div className="tactical-card-elevated space-y-3 rounded-xl border border-[var(--accent-amber)]/30 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Clock className="h-3.5 w-3.5 text-[var(--accent-amber)]" aria-hidden="true" />
                <span>截止时间（服务器时间 UTC-2）</span>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: '+6小时', hours: 6 },
                  { label: '+24小时', hours: 24 },
                  { label: '+3天', hours: 72 },
                  { label: '+7天', hours: 168 },
                ].map((preset) => (
                  <button
                    key={preset.hours}
                    type="button"
                    onClick={() => applyQuickOffsetHours(preset.hours)}
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="limited-deadline-date"
                  className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  截止日期（服务器时间）
                </label>
                <input
                  id="limited-deadline-date"
                  type="date"
                  value={deadlineDate}
                  onChange={(event) => setDeadlineDate(event.target.value)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-amber)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="limited-deadline-time"
                  className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  截止时间（服务器时间）
                </label>
                <input
                  id="limited-deadline-time"
                  type="time"
                  value={deadlineTime}
                  onChange={(event) => setDeadlineTime(event.target.value)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-amber)] focus:outline-none"
                />
              </div>
            </div>

            {deadlinePreview && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[11px]">
                <span className="font-mono text-[var(--text-secondary)]">
                  服: {deadlinePreview.serverDeadlineLabel} · 本地: {deadlinePreview.localDeadlineLabel}
                </span>
                <span
                  className={`font-mono font-semibold ${
                    deadlinePreview.isExpired
                      ? 'text-[var(--accent-rose)]'
                      : 'text-[var(--accent-amber)]'
                  }`}
                >
                  {deadlinePreview.isExpired
                    ? '已早于当前时间'
                    : `剩余 ${deadlinePreview.countdownLabel}`}
                </span>
              </div>
            )}
          </div>

          {/* Category */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[var(--text-primary)]">
              任务分类
            </span>
            <div className="flex flex-wrap gap-1.5">
              {TASK_CATEGORIES.map((item) => {
                const selected = category === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setCategory(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                      selected
                        ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${item.dotClass}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Completion Mode (hidden when Subtasks exist) */}
          <div className="tactical-card-elevated rounded-xl p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Hash className="h-3.5 w-3.5 text-[var(--accent-amber)]" aria-hidden="true" />
                <span>完成方式</span>
              </span>
              {subtaskDrafts.length === 0 && selectedAbsorbTaskIds.length === 0 && (
                <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
                  <button
                    type="button"
                    aria-pressed={completionType === 'checkbox'}
                    onClick={() => setCompletionType('checkbox')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      completionType === 'checkbox'
                        ? 'bg-[var(--accent-amber)] font-semibold text-slate-950'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    勾选模式
                  </button>
                  <button
                    type="button"
                    aria-pressed={completionType === 'counter'}
                    onClick={() => setCompletionType('counter')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      completionType === 'counter'
                        ? 'bg-[var(--accent-amber)] font-semibold text-slate-950'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    计次模式
                  </button>
                </div>
              )}
            </div>

            {subtaskDrafts.length + selectedAbsorbTaskIds.length > 0 ? (
              <p className="mt-2 rounded-lg border border-[var(--accent-amber)]/35 bg-[var(--accent-amber-soft)]/50 px-3 py-2 text-xs text-[var(--text-primary)]">
                当前任务包含 {subtaskDrafts.length + selectedAbsorbTaskIds.length} 项子任务，主任务完成状态由全部子任务自动推导（已隐藏主任务独立完成方式）。
              </p>
            ) : (
              completionType === 'counter' && (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <label
                    htmlFor="limited-counter-target"
                    className="text-xs font-medium text-[var(--text-secondary)]"
                  >
                    目标次数
                  </label>
                  <input
                    id="limited-counter-target"
                    type="number"
                    min={1}
                    max={999}
                    value={targetCountInput}
                    onChange={(event) => setTargetCountInput(event.target.value)}
                    className="w-24 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-amber)] focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5">
                    {[2, 3, 5, 10].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTargetCountInput(String(preset))}
                        className={`rounded-md border px-2 py-1 font-mono text-xs transition ${
                          targetCountInput === String(preset)
                            ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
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

          {/* Subtasks Editor */}
          <SubtaskEditorSection
            subtasks={subtaskDrafts}
            onChange={setSubtaskDrafts}
            accent="amber"
            canConvertCurrentTask={
              mode === 'edit' &&
              Boolean(initialTask) &&
              !(initialTask?.subtasks && initialTask.subtasks.length > 0) &&
              Boolean(currentTaskProgress) &&
              subtaskDrafts.length === 0
            }
            onConvertCurrentTask={() => {
              if (!initialTask || !currentTaskProgress) {
                return;
              }
              setSubtaskDrafts([
                createConvertedSubtaskEditorDraft(initialTask, currentTaskProgress),
              ]);
            }}
            absorbableTasks={mode === 'edit' ? absorbableTasks : undefined}
            selectedAbsorbTaskIds={selectedAbsorbTaskIds}
            onToggleAbsorbTask={(taskId) =>
              setSelectedAbsorbTaskIds((prev) =>
                prev.includes(taskId)
                  ? prev.filter((id) => id !== taskId)
                  : [...prev, taskId],
              )
            }
          />

          {/* Icon Picker */}
          <div className="tactical-card-elevated space-y-3 rounded-xl p-3.5">
            <span className="block text-xs font-semibold text-[var(--text-primary)]">
              任务图标 / 战术徽章
            </span>

            <div
              role="tablist"
              aria-label="限时任务图标来源"
              className="grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 sm:grid-cols-4"
            >
              <button
                type="button"
                role="tab"
                aria-selected={iconTab === 'tactical'}
                onClick={() => setIconTab('tactical')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  iconTab === 'tactical'
                    ? 'bg-[var(--accent-amber)] font-semibold text-slate-950'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>战术徽章</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={iconTab === 'lucide'}
                onClick={() => setIconTab('lucide')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  iconTab === 'lucide'
                    ? 'bg-[var(--accent-amber)] font-semibold text-slate-950'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                <span>图标库</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={iconTab === 'url'}
                onClick={() => setIconTab('url')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  iconTab === 'url'
                    ? 'bg-[var(--accent-amber)] font-semibold text-slate-950'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>图片 URL</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={iconTab === 'upload'}
                onClick={() => setIconTab('upload')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  iconTab === 'upload'
                    ? 'bg-[var(--accent-amber)] font-semibold text-slate-950'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>本地上传</span>
              </button>
            </div>

            {iconTab === 'tactical' && (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {TACTICAL_BADGES.map((badge) => {
                  const selected = tacticalBadgeId === badge.id;
                  return (
                    <button
                      key={badge.id}
                      type="button"
                      aria-label={badge.label}
                      aria-pressed={selected}
                      onClick={() => setTacticalBadgeId(badge.id)}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center transition ${
                        selected
                          ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] ring-1 ring-[var(--accent-amber)]/40'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-accent)]'
                      }`}
                    >
                      <span
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${badge.borderClass} ${badge.bgClass} ${badge.accentClass}`}
                      >
                        <TacticalBadgeSvg badgeId={badge.id} className="h-4 w-4" />
                      </span>
                      <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                        {badge.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {iconTab === 'lucide' && (
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                {TASK_LUCIDE_ICONS.map((item) => {
                  const selected = lucideIconId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={item.label}
                      aria-pressed={selected}
                      onClick={() => setLucideIconId(item.id)}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2 transition ${
                        selected
                          ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                      }`}
                    >
                      <TaskLucideGlyph iconId={item.id} className="h-4 w-4" />
                      <span className="text-[10px]">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {iconTab === 'url' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="limited-icon-url"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  图标图片 URL
                </label>
                <input
                  id="limited-icon-url"
                  type="url"
                  value={urlInput}
                  onChange={(event) => setUrlInput(event.target.value)}
                  placeholder="https://example.com/event-badge.png"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
                />
              </div>
            )}

            {iconTab === 'upload' && (
              <div className="space-y-2">
                <label
                  htmlFor="limited-icon-upload"
                  className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border-accent)] bg-[var(--bg-surface)] px-4 py-4 text-center transition hover:bg-[var(--bg-surface-hover)]"
                >
                  <ImageIcon className="h-5 w-5 text-[var(--accent-amber)]" aria-hidden="true" />
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {uploading ? '正在前端压缩缩略图...' : '点击上传限时任务自定义图标'}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    自动缩放至 {AVATAR_MAX_DIMENSION}×{AVATAR_MAX_DIMENSION} 以内并压缩至{' '}
                    {Math.round(AVATAR_MAX_BYTES / 1024)} KB 以下
                  </span>
                </label>
                <input
                  id="limited-icon-upload"
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  disabled={uploading}
                  className="sr-only"
                />
                {uploadMeta && (
                  <div className="flex items-center justify-between rounded-lg border border-[var(--accent-emerald)]/35 bg-[var(--accent-emerald-soft)] px-3 py-2 text-xs text-[var(--accent-emerald)]">
                    <span>
                      已压缩为 {uploadMeta.width}×{uploadMeta.height} 缩略图
                    </span>
                    <span className="font-mono font-semibold">
                      {formatKilobytes(uploadMeta.byteSize)}
                    </span>
                  </div>
                )}
                {uploadError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-[var(--accent-rose)]/40 bg-[var(--accent-rose-soft)] px-3 py-2 text-xs text-[var(--accent-rose)]"
                  >
                    {uploadError}
                  </p>
                )}
              </div>
            )}
          </div>

          {mode === 'create' && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5">
              <div>
                <label
                  htmlFor="limited-capture-task-pool"
                  className="cursor-pointer text-xs font-semibold text-[var(--text-primary)]"
                >
                  同时收录到公共任务池
                </label>
                <p className="text-[11px] text-[var(--text-muted)]">
                  默认开启：切换其他角色档案时可直接导入该限时活动，无需重复录入
                </p>
              </div>
              <input
                id="limited-capture-task-pool"
                type="checkbox"
                checked={captureToTaskPool}
                onChange={(event) => setCaptureToTaskPool(event.target.checked)}
                className="h-4 w-4 shrink-0 cursor-pointer accent-[var(--accent-amber)]"
              />
            </div>
          )}

          {formError && (
            <p
              role="alert"
              className="rounded-xl border border-[var(--accent-rose)]/40 bg-[var(--accent-rose-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-rose)]"
            >
              {formError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-amber)] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:brightness-110 disabled:opacity-45"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{mode === 'edit' ? '保存修改' : '创建限时任务'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
