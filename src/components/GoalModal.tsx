import {
  Calendar,
  Check,
  Flag,
  Hash,
  Image as ImageIcon,
  Link2,
  Sparkles,
  Star,
  Upload,
  X,
} from 'lucide-react';
import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  AVATAR_MAX_BYTES,
  AVATAR_MAX_DIMENSION,
  type CompressedAvatarResult,
  isValidAvatarUrl,
} from '../domain/avatar';
import {
  DEFAULT_GOAL_CATEGORY,
  DEFAULT_GOAL_PRESET_ICON_ID,
  DEFAULT_GOAL_TARGET_STARS,
  DEFAULT_NUMERIC_GOAL_TARGET,
  DEFAULT_NUMERIC_GOAL_UNIT,
  GOAL_CATEGORIES,
  GOAL_PRESET_ICONS,
  MAX_GOAL_TARGET_STARS,
  MAX_NUMERIC_GOAL_VALUE,
  MIN_GOAL_TARGET_STARS,
  MIN_NUMERIC_GOAL_TARGET,
  createDefaultGoalIcon,
  formatGoalProgressSummary,
  sanitizeGoalProgress,
  sanitizeGoalTargetDate,
} from '../domain/goals';
import type {
  Goal,
  GoalCategoryId,
  GoalDraft,
  GoalIcon,
  GoalPresetIconId,
  GoalProgress,
} from '../domain/types';
import type { AvatarCompressorFn } from '../env/types';
import { GoalIconBadge, GoalPresetIconSvg } from './GoalIconBadge';

interface GoalModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialGoal?: Goal | null;
  compressAvatar: AvatarCompressorFn;
  onSubmit: (draft: GoalDraft) => void;
  onClose: () => void;
}

type IconTab = 'preset' | 'url' | 'upload';
type ProgressMode = GoalProgress['mode'];

function formatKilobytes(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function GoalModal({
  open,
  mode,
  initialGoal = null,
  compressAvatar,
  onSubmit,
  onClose,
}: GoalModalProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<GoalCategoryId>(DEFAULT_GOAL_CATEGORY);
  const [targetDate, setTargetDate] = useState('');
  const [notes, setNotes] = useState('');

  // Progress mode state
  const [progressMode, setProgressMode] = useState<ProgressMode>('none');
  const [numericCurrentInput, setNumericCurrentInput] = useState('0');
  const [numericTargetInput, setNumericTargetInput] = useState(
    String(DEFAULT_NUMERIC_GOAL_TARGET),
  );
  const [numericUnitInput, setNumericUnitInput] = useState(
    DEFAULT_NUMERIC_GOAL_UNIT,
  );
  const [currentStarsInput, setCurrentStarsInput] = useState('0');
  const [targetStarsInput, setTargetStarsInput] = useState(
    String(DEFAULT_GOAL_TARGET_STARS),
  );

  // Icon / image picker state
  const [iconTab, setIconTab] = useState<IconTab>('preset');
  const [presetId, setPresetId] = useState<GoalPresetIconId>(
    DEFAULT_GOAL_PRESET_ICON_ID,
  );
  const [urlInput, setUrlInput] = useState('');
  const [uploadedDataUrl, setUploadedDataUrl] = useState('');
  const [uploadMeta, setUploadMeta] = useState<CompressedAvatarResult | null>(
    null,
  );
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

    if (mode === 'edit' && initialGoal) {
      setTitle(initialGoal.title);
      setCategory(initialGoal.category);
      setTargetDate(initialGoal.targetDate ?? '');
      setNotes(initialGoal.notes ?? '');

      setProgressMode(initialGoal.progress.mode);
      if (initialGoal.progress.mode === 'numeric') {
        setNumericCurrentInput(String(initialGoal.progress.current));
        setNumericTargetInput(String(initialGoal.progress.target));
        setNumericUnitInput(initialGoal.progress.unit);
        setCurrentStarsInput('0');
        setTargetStarsInput(String(DEFAULT_GOAL_TARGET_STARS));
      } else if (initialGoal.progress.mode === 'stars') {
        setCurrentStarsInput(String(initialGoal.progress.currentStars));
        setTargetStarsInput(String(initialGoal.progress.targetStars));
        setNumericCurrentInput('0');
        setNumericTargetInput(String(DEFAULT_NUMERIC_GOAL_TARGET));
        setNumericUnitInput(DEFAULT_NUMERIC_GOAL_UNIT);
      } else {
        setNumericCurrentInput('0');
        setNumericTargetInput(String(DEFAULT_NUMERIC_GOAL_TARGET));
        setNumericUnitInput(DEFAULT_NUMERIC_GOAL_UNIT);
        setCurrentStarsInput('0');
        setTargetStarsInput(String(DEFAULT_GOAL_TARGET_STARS));
      }

      if (initialGoal.icon.kind === 'preset') {
        setIconTab('preset');
        setPresetId(initialGoal.icon.presetId);
        setUrlInput('');
        setUploadedDataUrl('');
      } else if (initialGoal.icon.kind === 'url') {
        setIconTab('url');
        setUrlInput(initialGoal.icon.url);
        setPresetId(DEFAULT_GOAL_PRESET_ICON_ID);
        setUploadedDataUrl('');
      } else {
        setIconTab('upload');
        setUploadedDataUrl(initialGoal.icon.dataUrl);
        setPresetId(DEFAULT_GOAL_PRESET_ICON_ID);
        setUrlInput('');
      }
    } else {
      setTitle('');
      setCategory(DEFAULT_GOAL_CATEGORY);
      setTargetDate('');
      setNotes('');
      setProgressMode('none');
      setNumericCurrentInput('0');
      setNumericTargetInput(String(DEFAULT_NUMERIC_GOAL_TARGET));
      setNumericUnitInput(DEFAULT_NUMERIC_GOAL_UNIT);
      setCurrentStarsInput('0');
      setTargetStarsInput(String(DEFAULT_GOAL_TARGET_STARS));
      setIconTab('preset');
      setPresetId(DEFAULT_GOAL_PRESET_ICON_ID);
      setUrlInput('');
      setUploadedDataUrl('');
    }
  }, [open, mode, initialGoal]);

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

  const previewIcon: GoalIcon = useMemo(() => {
    if (iconTab === 'url' && isValidAvatarUrl(urlInput)) {
      return { kind: 'url', url: urlInput.trim() };
    }
    if (iconTab === 'upload' && uploadedDataUrl) {
      return { kind: 'upload', dataUrl: uploadedDataUrl };
    }
    return createDefaultGoalIcon(presetId);
  }, [iconTab, presetId, urlInput, uploadedDataUrl]);

  const previewProgress: GoalProgress = useMemo(() => {
    if (progressMode === 'numeric') {
      return sanitizeGoalProgress({
        mode: 'numeric',
        current: Number(numericCurrentInput),
        target: Number(numericTargetInput),
        unit: numericUnitInput,
      });
    }
    if (progressMode === 'stars') {
      return sanitizeGoalProgress({
        mode: 'stars',
        currentStars: Number(currentStarsInput),
        targetStars: Number(targetStarsInput),
      });
    }
    return { mode: 'none' };
  }, [
    progressMode,
    numericCurrentInput,
    numericTargetInput,
    numericUnitInput,
    currentStarsInput,
    targetStarsInput,
  ]);

  if (!open) {
    return null;
  }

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
      setFormError('请输入目标标题。');
      return;
    }

    let icon: GoalIcon;
    if (iconTab === 'url') {
      if (!isValidAvatarUrl(urlInput)) {
        setFormError('请输入有效的 http:// 或 https:// 图片链接。');
        return;
      }
      icon = { kind: 'url', url: urlInput.trim() };
    } else if (iconTab === 'upload') {
      if (!uploadedDataUrl) {
        setFormError('请先上传一张本地图片，或切换回预设图标。');
        return;
      }
      icon = { kind: 'upload', dataUrl: uploadedDataUrl };
    } else {
      icon = { kind: 'preset', presetId };
    }

    let progress: GoalProgress = { mode: 'none' };
    if (progressMode === 'numeric') {
      const parsedTarget = Number(numericTargetInput);
      const parsedCurrent = Number(numericCurrentInput);
      if (
        !Number.isFinite(parsedTarget) ||
        parsedTarget < MIN_NUMERIC_GOAL_TARGET ||
        parsedTarget > MAX_NUMERIC_GOAL_VALUE
      ) {
        setFormError('目标数值必须为大于等于 1 的有效数字。');
        return;
      }
      if (!Number.isFinite(parsedCurrent) || parsedCurrent < 0) {
        setFormError('当前数值不能为负数。');
        return;
      }
      progress = sanitizeGoalProgress({
        mode: 'numeric',
        current: parsedCurrent,
        target: parsedTarget,
        unit: numericUnitInput,
      });
    } else if (progressMode === 'stars') {
      const parsedTargetStars = Number(targetStarsInput);
      const parsedCurrentStars = Number(currentStarsInput);
      if (
        !Number.isFinite(parsedTargetStars) ||
        parsedTargetStars < MIN_GOAL_TARGET_STARS ||
        parsedTargetStars > MAX_GOAL_TARGET_STARS
      ) {
        setFormError(
          `目标星级需在 ${MIN_GOAL_TARGET_STARS} ~ ${MAX_GOAL_TARGET_STARS} 之间。`,
        );
        return;
      }
      if (!Number.isFinite(parsedCurrentStars) || parsedCurrentStars < 0) {
        setFormError('当前星级不能为负数。');
        return;
      }
      progress = sanitizeGoalProgress({
        mode: 'stars',
        currentStars: parsedCurrentStars,
        targetStars: parsedTargetStars,
      });
    }

    let normalizedDate: string | undefined;
    if (targetDate.trim() !== '') {
      normalizedDate = sanitizeGoalTargetDate(targetDate);
      if (!normalizedDate) {
        setFormError('目标日期格式无效，请使用 YYYY-MM-DD。');
        return;
      }
    }

    onSubmit({
      title: trimmedTitle,
      category,
      icon,
      progress,
      targetDate: normalizedDate,
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'create' ? '新增长期大目标' : '编辑长期大目标'}
        className="tactical-card flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border-b-0 shadow-2xl sm:max-h-[92vh] sm:rounded-2xl sm:border-b"
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-[var(--border-subtle)] sm:hidden" />

        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5 sm:py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]">
              <Flag className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                {mode === 'create' ? '新增长期大目标' : '编辑长期大目标'}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                归属当前角色档案，绝不影响今日任务进度条
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-5 sm:py-4"
        >
          {/* Live Preview Banner */}
          <div className="tactical-card-elevated flex items-center gap-3.5 rounded-xl p-3">
            <GoalIconBadge
              icon={previewIcon}
              title={title.trim() || '大目标预览'}
              size="lg"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold text-[var(--text-primary)]">
                {title.trim() || '目标标题预览（例如：将英雄升至 5★）'}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                <span>
                  {GOAL_CATEGORIES.find((c) => c.id === category)?.label}
                </span>
                <span>·</span>
                <span>{formatGoalProgressSummary(previewProgress)}</span>
              </div>
            </div>
          </div>

          {/* Title */}
          <div>
            <label
              htmlFor="goal-title-input"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
            >
              目标标题 <span className="text-[var(--accent-rose)]">*</span>
            </label>
            <input
              id="goal-title-input"
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="例如：将 Adam 升至 5★、解锁 T10 兵种、总部升 30 级"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-amber)] focus:outline-none"
            />
          </div>

          {/* Category Tag */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              分类标签
            </span>
            <div className="flex flex-wrap gap-2">
              {GOAL_CATEGORIES.map((item) => {
                const selected = category === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setCategory(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      selected
                        ? `${item.badgeClass} ring-1 ring-current`
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${item.dotClass}`}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Progress Mode */}
          <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/60 p-3.5">
            <span className="block text-xs font-semibold text-[var(--text-secondary)]">
              进度追踪方式
            </span>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                aria-pressed={progressMode === 'none'}
                onClick={() => setProgressMode('none')}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                  progressMode === 'none'
                    ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                }`}
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>无数值进度</span>
              </button>

              <button
                type="button"
                aria-pressed={progressMode === 'numeric'}
                onClick={() => setProgressMode('numeric')}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                  progressMode === 'numeric'
                    ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                }`}
              >
                <Hash className="h-3.5 w-3.5" aria-hidden="true" />
                <span>数值进度</span>
              </button>

              <button
                type="button"
                aria-pressed={progressMode === 'stars'}
                onClick={() => setProgressMode('stars')}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                  progressMode === 'stars'
                    ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                }`}
              >
                <Star className="h-3.5 w-3.5" aria-hidden="true" />
                <span>星级进度</span>
              </button>
            </div>

            {progressMode === 'numeric' && (
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="goal-numeric-current"
                    className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                  >
                    当前数值
                  </label>
                  <input
                    id="goal-numeric-current"
                    type="number"
                    min={0}
                    max={MAX_NUMERIC_GOAL_VALUE}
                    value={numericCurrentInput}
                    onChange={(event) => setNumericCurrentInput(event.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="goal-numeric-target"
                    className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                  >
                    目标数值
                  </label>
                  <input
                    id="goal-numeric-target"
                    type="number"
                    min={MIN_NUMERIC_GOAL_TARGET}
                    max={MAX_NUMERIC_GOAL_VALUE}
                    value={numericTargetInput}
                    onChange={(event) => setNumericTargetInput(event.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="goal-numeric-unit"
                    className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                  >
                    单位（可选）
                  </label>
                  <input
                    id="goal-numeric-unit"
                    type="text"
                    value={numericUnitInput}
                    onChange={(event) => setNumericUnitInput(event.target.value)}
                    placeholder="如：碎片 / 级 / 金币"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
                  />
                </div>
              </div>
            )}

            {progressMode === 'stars' && (
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="goal-stars-current"
                    className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                  >
                    当前星级（支持 0.5 半星）
                  </label>
                  <input
                    id="goal-stars-current"
                    type="number"
                    min={0}
                    max={MAX_GOAL_TARGET_STARS}
                    step={0.5}
                    value={currentStarsInput}
                    onChange={(event) => setCurrentStarsInput(event.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-amber)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="goal-stars-target"
                    className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                  >
                    目标星级（1 ~ {MAX_GOAL_TARGET_STARS}）
                  </label>
                  <input
                    id="goal-stars-target"
                    type="number"
                    min={MIN_GOAL_TARGET_STARS}
                    max={MAX_GOAL_TARGET_STARS}
                    step={1}
                    value={targetStarsInput}
                    onChange={(event) => setTargetStarsInput(event.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-amber)] focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Icon / Hero Image Picker */}
          <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/60 p-3.5">
            <span className="block text-xs font-semibold text-[var(--text-secondary)]">
              目标图标 / 英雄头像
            </span>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                aria-pressed={iconTab === 'preset'}
                onClick={() => setIconTab('preset')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  iconTab === 'preset'
                    ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>预设图标</span>
              </button>
              <button
                type="button"
                aria-pressed={iconTab === 'url'}
                onClick={() => setIconTab('url')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  iconTab === 'url'
                    ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                }`}
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>外链图片</span>
              </button>
              <button
                type="button"
                aria-pressed={iconTab === 'upload'}
                onClick={() => setIconTab('upload')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  iconTab === 'upload'
                    ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                }`}
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>本地上传</span>
              </button>
            </div>

            {iconTab === 'preset' && (
              <div className="grid grid-cols-4 gap-2 pt-1">
                {GOAL_PRESET_ICONS.map((preset) => {
                  const selected = presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-label={`预设图标：${preset.label}`}
                      aria-pressed={selected}
                      onClick={() => setPresetId(preset.id)}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] font-medium transition ${
                        selected
                          ? `${preset.borderClass} ${preset.bgClass} ${preset.accentClass} ring-1 ring-current`
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                      }`}
                    >
                      <GoalPresetIconSvg
                        presetId={preset.id}
                        className="h-5 w-5"
                      />
                      <span className="truncate">{preset.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {iconTab === 'url' && (
              <div className="pt-1">
                <label
                  htmlFor="goal-icon-url"
                  className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                >
                  自定义图片 URL（英雄头像 / 装备图）
                </label>
                <input
                  id="goal-icon-url"
                  type="url"
                  value={urlInput}
                  onChange={(event) => setUrlInput(event.target.value)}
                  placeholder="https://example.com/adam-hero.png"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
                />
              </div>
            )}

            {iconTab === 'upload' && (
              <div className="space-y-2 pt-1">
                <label
                  htmlFor="goal-icon-upload"
                  className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-accent)] bg-[var(--bg-surface)] px-4 py-3 text-xs font-medium text-[var(--accent-cyan)] transition hover:bg-[var(--accent-cyan-soft)]"
                >
                  <ImageIcon className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {uploading
                      ? '正在压缩图片…'
                      : '上传目标图片（前端自动压缩至 ≤ 32 KB）'}
                  </span>
                </label>
                <input
                  id="goal-icon-upload"
                  type="file"
                  accept="image/*"
                  aria-label="上传目标图片"
                  onChange={handleFileUpload}
                  className="sr-only"
                />
                {uploadMeta && (
                  <p className="flex items-center gap-1.5 text-[11px] text-[var(--accent-emerald)]">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      压缩完成：{uploadMeta.width}×{uploadMeta.height}px ·{' '}
                      {formatKilobytes(uploadMeta.byteSize)}
                    </span>
                  </p>
                )}
                {uploadError && (
                  <p role="alert" className="text-xs text-[var(--accent-rose)]">
                    {uploadError}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Optional Target Date & Notes */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="goal-target-date"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]"
              >
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>目标日期（可选）</span>
              </label>
              <input
                id="goal-target-date"
                type="date"
                value={targetDate}
                onChange={(event) => setTargetDate(event.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="goal-notes-input"
                className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                目标备注（可选）
              </label>
              <textarea
                id="goal-notes-input"
                rows={2}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="记录关键前置条件、资源分配或阶段策略"
                className="w-full resize-none rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
              />
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--accent-rose)]/40 bg-[var(--accent-rose-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-rose)]"
            >
              {formError}
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-amber)] px-4 py-2 text-xs font-bold text-slate-950 transition hover:brightness-110 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{mode === 'create' ? '保存大目标' : '保存修改'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
