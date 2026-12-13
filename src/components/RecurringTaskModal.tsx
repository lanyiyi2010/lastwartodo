import {
  Calendar,
  Check,
  Clock,
  Hash,
  Image as ImageIcon,
  Link2,
  Pause,
  Play,
  Repeat,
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
  type GameDay,
  WEEKDAY_ORDER_MON_FIRST,
  WEEKDAY_SHORT_LABELS,
  computeAnchorGameDayForCycleDay,
  computeAnchorWeekForCurrentWeek,
  evaluateDailyTimeWindow,
  formatRecurrenceSummary,
  getCycleWeekIndex,
  getEveryNDaysCycleDayIndex,
  isValidDailyTimeWindow,
  isValidGameDay,
  matchesRecurrenceRule,
} from '../domain/schedule';
import {
  DEFAULT_TACTICAL_BADGE_ID,
  DEFAULT_TASK_CATEGORY,
  TACTICAL_BADGES,
  TASK_CATEGORIES,
  TASK_LUCIDE_ICONS,
  createDefaultTaskIcon,
} from '../domain/taskAssets';
import type {
  DailyTimeWindow,
  EffectiveDateRange,
  RecurrenceRule,
  RecurringTask,
  RecurringTaskDraft,
  TacticalBadgeId,
  TaskCategoryId,
  TaskCompletionMode,
  TaskIcon,
  TaskLucideIconId,
  Weekday,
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

interface RecurringTaskModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initialTask?: RecurringTask | null;
  headingOverride?: string;
  currentGameDay: GameDay;
  now: Date;
  localTimeZone?: string;
  cycleAnchorWeekStart: GameDay;
  compressAvatar: AvatarCompressorFn;
  currentTaskProgress?: { completed: boolean; counterValue: number };
  absorbableTasks?: AbsorbableTaskOption[];
  onSubmit: (draft: RecurringTaskDraft) => void;
  onTogglePause?: () => void;
  onClose: () => void;
}

type IconTab = 'tactical' | 'lucide' | 'url' | 'upload';
type RecurrenceType = RecurrenceRule['type'];

function formatKilobytes(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function RecurringTaskModal({
  open,
  mode,
  initialTask = null,
  headingOverride,
  currentGameDay,
  now,
  localTimeZone,
  cycleAnchorWeekStart,
  compressAvatar,
  currentTaskProgress,
  absorbableTasks,
  onSubmit,
  onTogglePause,
  onClose,
}: RecurringTaskModalProps) {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState<TaskCategoryId>(DEFAULT_TASK_CATEGORY);
  const [captureToTaskPool, setCaptureToTaskPool] = useState(true);

  // Completion mode
  const [completionType, setCompletionType] = useState<'checkbox' | 'counter'>('checkbox');
  const [targetCountInput, setTargetCountInput] = useState('5');
  const [subtaskDrafts, setSubtaskDrafts] = useState<SubtaskEditorDraft[]>([]);
  const [selectedAbsorbTaskIds, setSelectedAbsorbTaskIds] = useState<string[]>([]);

  // Recurrence rule state
  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>('daily');
  const [weekdays, setWeekdays] = useState<Weekday[]>([1, 2, 3, 4, 5, 6]);
  const [intervalDaysInput, setIntervalDaysInput] = useState('2');
  const [anchorGameDay, setAnchorGameDay] = useState<GameDay>(currentGameDay);
  const [dayOfMonthInput, setDayOfMonthInput] = useState('1');
  const [cycleWeeksInput, setCycleWeeksInput] = useState('3');
  const [activeWeeks, setActiveWeeks] = useState<number[]>([1]);
  const [cycleWeekdays, setCycleWeekdays] = useState<Weekday[]>([]);
  const [independentCycleEnabled, setIndependentCycleEnabled] = useState(false);
  const [independentCurrentWeek, setIndependentCurrentWeek] = useState(1);

  // Daily time window
  const [timeWindowEnabled, setTimeWindowEnabled] = useState(false);
  const [startTime, setStartTime] = useState('12:00');
  const [endTime, setEndTime] = useState('14:00');

  // Effective date range
  const [effectiveRangeEnabled, setEffectiveRangeEnabled] = useState(false);
  const [startGameDay, setStartGameDay] = useState('');
  const [endGameDay, setEndGameDay] = useState('');

  // Icon picker state
  const [iconTab, setIconTab] = useState<IconTab>('tactical');
  const [tacticalBadgeId, setTacticalBadgeId] = useState<TacticalBadgeId>(
    DEFAULT_TACTICAL_BADGE_ID,
  );
  const [lucideIconId, setLucideIconId] = useState<TaskLucideIconId>('shield');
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

      setRecurrenceType(initialTask.recurrence.type);
      setWeekdays(
        initialTask.recurrence.type === 'weekdays'
          ? [...initialTask.recurrence.weekdays]
          : [1, 2, 3, 4, 5, 6],
      );
      setIntervalDaysInput(
        initialTask.recurrence.type === 'everyNDays'
          ? String(initialTask.recurrence.intervalDays)
          : '2',
      );
      setAnchorGameDay(
        initialTask.recurrence.type === 'everyNDays'
          ? initialTask.recurrence.anchorGameDay
          : currentGameDay,
      );
      setDayOfMonthInput(
        initialTask.recurrence.type === 'dayOfMonth'
          ? String(initialTask.recurrence.dayOfMonth)
          : '1',
      );
      setCycleWeeksInput(
        initialTask.recurrence.type === 'weekOfCycle'
          ? String(initialTask.recurrence.cycleWeeks)
          : '3',
      );
      setActiveWeeks(
        initialTask.recurrence.type === 'weekOfCycle'
          ? [...initialTask.recurrence.activeWeeks]
          : [1],
      );
      setCycleWeekdays(
        initialTask.recurrence.type === 'weekOfCycle' &&
          initialTask.recurrence.weekdays
          ? [...initialTask.recurrence.weekdays]
          : [],
      );
      if (
        initialTask.recurrence.type === 'weekOfCycle' &&
        initialTask.recurrence.anchorWeekStart &&
        isValidGameDay(initialTask.recurrence.anchorWeekStart)
      ) {
        setIndependentCycleEnabled(true);
        setIndependentCurrentWeek(
          getCycleWeekIndex(
            currentGameDay,
            initialTask.recurrence.cycleWeeks,
            initialTask.recurrence.anchorWeekStart,
          ),
        );
      } else {
        setIndependentCycleEnabled(false);
        const initCycleWeeks =
          initialTask.recurrence.type === 'weekOfCycle'
            ? initialTask.recurrence.cycleWeeks
            : 3;
        setIndependentCurrentWeek(
          getCycleWeekIndex(currentGameDay, initCycleWeeks, cycleAnchorWeekStart),
        );
      }

      if (initialTask.timeWindow) {
        setTimeWindowEnabled(true);
        setStartTime(initialTask.timeWindow.startTime);
        setEndTime(initialTask.timeWindow.endTime);
      } else {
        setTimeWindowEnabled(false);
        setStartTime('12:00');
        setEndTime('14:00');
      }

      if (
        initialTask.effectiveRange &&
        (initialTask.effectiveRange.startGameDay ||
          initialTask.effectiveRange.endGameDay)
      ) {
        setEffectiveRangeEnabled(true);
        setStartGameDay(initialTask.effectiveRange.startGameDay ?? '');
        setEndGameDay(initialTask.effectiveRange.endGameDay ?? '');
      } else {
        setEffectiveRangeEnabled(false);
        setStartGameDay('');
        setEndGameDay('');
      }

      if (initialTask.icon.kind === 'tactical') {
        setIconTab('tactical');
        setTacticalBadgeId(initialTask.icon.badgeId);
        setLucideIconId('shield');
        setUrlInput('');
        setUploadedDataUrl('');
      } else if (initialTask.icon.kind === 'lucide') {
        setIconTab('lucide');
        setLucideIconId(initialTask.icon.iconId);
        setTacticalBadgeId(DEFAULT_TACTICAL_BADGE_ID);
        setUrlInput('');
        setUploadedDataUrl('');
      } else if (initialTask.icon.kind === 'url') {
        setIconTab('url');
        setUrlInput(initialTask.icon.url);
        setTacticalBadgeId(DEFAULT_TACTICAL_BADGE_ID);
        setLucideIconId('shield');
        setUploadedDataUrl('');
      } else {
        setIconTab('upload');
        setUploadedDataUrl(initialTask.icon.dataUrl);
        setTacticalBadgeId(DEFAULT_TACTICAL_BADGE_ID);
        setLucideIconId('shield');
        setUrlInput('');
      }
    } else {
      setTitle('');
      setNotes('');
      setCategory(DEFAULT_TASK_CATEGORY);
      setCompletionType('checkbox');
      setTargetCountInput('5');
      setSubtaskDrafts([]);
      setRecurrenceType('daily');
      setWeekdays([1, 2, 3, 4, 5, 6]);
      setIntervalDaysInput('2');
      setAnchorGameDay(currentGameDay);
      setDayOfMonthInput('1');
      setCycleWeeksInput('3');
      setActiveWeeks([1]);
      setCycleWeekdays([]);
      setIndependentCycleEnabled(false);
      setIndependentCurrentWeek(
        getCycleWeekIndex(currentGameDay, 3, cycleAnchorWeekStart),
      );
      setTimeWindowEnabled(false);
      setStartTime('12:00');
      setEndTime('14:00');
      setEffectiveRangeEnabled(false);
      setStartGameDay('');
      setEndGameDay('');
      setIconTab('tactical');
      setTacticalBadgeId(DEFAULT_TACTICAL_BADGE_ID);
      setLucideIconId('shield');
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

  const parsedCycleWeeks = useMemo(() => {
    const num = Number.parseInt(cycleWeeksInput, 10);
    if (!Number.isFinite(num)) {
      return 3;
    }
    return Math.max(2, Math.min(12, num));
  }, [cycleWeeksInput]);

  const parsedIntervalDays = useMemo(() => {
    const num = Number.parseInt(intervalDaysInput, 10);
    if (!Number.isFinite(num)) {
      return 2;
    }
    return Math.max(1, Math.min(365, num));
  }, [intervalDaysInput]);

  const clampedIndependentWeek = Math.max(
    1,
    Math.min(parsedCycleWeeks, independentCurrentWeek),
  );

  const computedIndependentAnchorWeek = useMemo(
    () =>
      computeAnchorWeekForCurrentWeek(
        currentGameDay,
        clampedIndependentWeek,
        parsedCycleWeeks,
      ),
    [currentGameDay, clampedIndependentWeek, parsedCycleWeeks],
  );

  const currentEveryNDaysPos = useMemo(
    () =>
      isValidGameDay(anchorGameDay)
        ? getEveryNDaysCycleDayIndex(
            currentGameDay,
            parsedIntervalDays,
            anchorGameDay,
          )
        : 1,
    [currentGameDay, parsedIntervalDays, anchorGameDay],
  );

  const daysUntilNextEveryNTrigger =
    currentEveryNDaysPos === 1
      ? 0
      : parsedIntervalDays - currentEveryNDaysPos + 1;

  const previewRecurrence: RecurrenceRule = useMemo(() => {
    switch (recurrenceType) {
      case 'daily':
        return { type: 'daily' };
      case 'weekdays':
        return { type: 'weekdays', weekdays };
      case 'everyNDays': {
        return {
          type: 'everyNDays',
          intervalDays: parsedIntervalDays,
          anchorGameDay: isValidGameDay(anchorGameDay) ? anchorGameDay : currentGameDay,
        };
      }
      case 'dayOfMonth': {
        const day = Math.max(1, Math.min(31, Number.parseInt(dayOfMonthInput, 10) || 1));
        return { type: 'dayOfMonth', dayOfMonth: day };
      }
      case 'lastDayOfMonth':
        return { type: 'lastDayOfMonth' };
      case 'weekOfCycle': {
        const filteredActive = activeWeeks.filter(
          (week) => week >= 1 && week <= parsedCycleWeeks,
        );
        return {
          type: 'weekOfCycle',
          cycleWeeks: parsedCycleWeeks,
          activeWeeks: filteredActive,
          ...(cycleWeekdays.length > 0 ? { weekdays: cycleWeekdays } : {}),
          ...(independentCycleEnabled
            ? { anchorWeekStart: computedIndependentAnchorWeek }
            : {}),
        };
      }
    }
  }, [
    recurrenceType,
    weekdays,
    parsedIntervalDays,
    anchorGameDay,
    currentGameDay,
    dayOfMonthInput,
    parsedCycleWeeks,
    activeWeeks,
    cycleWeekdays,
    independentCycleEnabled,
    computedIndependentAnchorWeek,
  ]);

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

  const timeWindowPreview = useMemo(() => {
    if (!timeWindowEnabled) {
      return null;
    }
    return evaluateDailyTimeWindow({ startTime, endTime }, now, {
      gameDay: currentGameDay,
      localTimeZone,
    });
  }, [timeWindowEnabled, startTime, endTime, now, currentGameDay, localTimeZone]);

  const globalCycleWeekPreview = useMemo(
    () => getCycleWeekIndex(currentGameDay, parsedCycleWeeks, cycleAnchorWeekStart),
    [currentGameDay, parsedCycleWeeks, cycleAnchorWeekStart],
  );

  const currentCycleWeekPreview = independentCycleEnabled
    ? clampedIndependentWeek
    : globalCycleWeekPreview;

  const isWeekOfCycleActiveToday = useMemo(
    () =>
      previewRecurrence.type === 'weekOfCycle' &&
      matchesRecurrenceRule(previewRecurrence, currentGameDay, {
        cycleAnchorWeekStart,
      }),
    [previewRecurrence, currentGameDay, cycleAnchorWeekStart],
  );

  if (!open) {
    return null;
  }

  const toggleWeekday = (
    day: Weekday,
    list: Weekday[],
    setter: (next: Weekday[]) => void,
  ) => {
    if (list.includes(day)) {
      setter(list.filter((item) => item !== day));
    } else {
      setter([...list, day].sort((a, b) => a - b));
    }
  };

  const toggleActiveCycleWeek = (week: number) => {
    if (activeWeeks.includes(week)) {
      setActiveWeeks(activeWeeks.filter((item) => item !== week));
    } else {
      setActiveWeeks([...activeWeeks, week].sort((a, b) => a - b));
    }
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
      setFormError('请输入任务标题。');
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

    // Validate recurrence rule
    let recurrence: RecurrenceRule;
    if (recurrenceType === 'weekdays') {
      if (weekdays.length === 0) {
        setFormError('请至少选择一个星期。');
        return;
      }
      recurrence = { type: 'weekdays', weekdays };
    } else if (recurrenceType === 'everyNDays') {
      const interval = Number.parseInt(intervalDaysInput, 10);
      if (!Number.isInteger(interval) || interval < 1 || interval > 365) {
        setFormError('间隔天数必须为 1 ~ 365 之间的整数。');
        return;
      }
      if (!isValidGameDay(anchorGameDay)) {
        setFormError('请填写有效的基准游戏日日期（YYYY-MM-DD）。');
        return;
      }
      recurrence = {
        type: 'everyNDays',
        intervalDays: interval,
        anchorGameDay,
      };
    } else if (recurrenceType === 'dayOfMonth') {
      const day = Number.parseInt(dayOfMonthInput, 10);
      if (!Number.isInteger(day) || day < 1 || day > 31) {
        setFormError('每月指定日期必须为 1 ~ 31 之间的整数。');
        return;
      }
      recurrence = { type: 'dayOfMonth', dayOfMonth: day };
    } else if (recurrenceType === 'lastDayOfMonth') {
      recurrence = { type: 'lastDayOfMonth' };
    } else if (recurrenceType === 'weekOfCycle') {
      const validWeeks = activeWeeks.filter(
        (week) => week >= 1 && week <= parsedCycleWeeks,
      );
      if (validWeeks.length === 0) {
        setFormError('请至少选择一个生效周次（第 K 周）。');
        return;
      }
      recurrence = {
        type: 'weekOfCycle',
        cycleWeeks: parsedCycleWeeks,
        activeWeeks: validWeeks,
        ...(cycleWeekdays.length > 0 ? { weekdays: cycleWeekdays } : {}),
        ...(independentCycleEnabled
          ? { anchorWeekStart: computedIndependentAnchorWeek }
          : {}),
      };
    } else {
      recurrence = { type: 'daily' };
    }

    // Validate daily time window
    let timeWindow: DailyTimeWindow | undefined;
    if (timeWindowEnabled) {
      const candidate: DailyTimeWindow = { startTime, endTime };
      if (!isValidDailyTimeWindow(candidate)) {
        setFormError('每日时段窗口无效：结束时间必须晚于开始时间（服务器时间 00:00 ~ 23:59）。');
        return;
      }
      timeWindow = candidate;
    }

    // Validate effective date range
    let effectiveRange: EffectiveDateRange | undefined;
    if (effectiveRangeEnabled) {
      const start = startGameDay.trim() || undefined;
      const end = endGameDay.trim() || undefined;
      if (start && !isValidGameDay(start)) {
        setFormError('生效开始日期格式无效。');
        return;
      }
      if (end && !isValidGameDay(end)) {
        setFormError('生效结束日期格式无效。');
        return;
      }
      if (start && end && start > end) {
        setFormError('生效结束日期不能早于开始日期。');
        return;
      }
      if (start || end) {
        effectiveRange = {
          ...(start ? { startGameDay: start } : {}),
          ...(end ? { endGameDay: end } : {}),
        };
      }
    }

    // Validate icon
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
      recurrence,
      timeWindow,
      effectiveRange,
      ...(mode === 'create' ? { captureToTaskPool } : {}),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-heading"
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
              title={title.trim() || '周期任务'}
              size="md"
            />
            <div className="min-w-0">
              <h2
                id="task-modal-heading"
                className="truncate text-base font-bold text-[var(--text-primary)]"
              >
                {headingOverride ??
                  (mode === 'edit' ? '编辑周期任务' : '新建周期 / 计次任务')}
              </h2>
              <p className="truncate text-xs text-[var(--text-muted)]">
                周期预览：{formatRecurrenceSummary(previewRecurrence)}
                {subtaskDrafts.length + selectedAbsorbTaskIds.length > 0
                  ? ` · 含 ${subtaskDrafts.length + selectedAbsorbTaskIds.length} 项子任务`
                  : completionType === 'counter'
                    ? ` · 计次目标 ${targetCountInput || '?'} 次`
                    : ' · 勾选完成'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭任务编辑"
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
          {/* Basic Info */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="task-modal-title-input"
                className="mb-1 block text-xs font-semibold text-[var(--text-primary)]"
              >
                {mode === 'edit' ? '编辑任务标题' : '任务标题'}
              </label>
              <input
                id="task-modal-title-input"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="例如：秘密任务、风暴竞技场、荣耀商店"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="task-modal-notes-input"
                className="mb-1 block text-xs font-semibold text-[var(--text-primary)]"
              >
                {mode === 'edit' ? '编辑任务备注' : '任务备注（可选）'}
              </label>
              <input
                id="task-modal-notes-input"
                type="text"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="例如：优先刷金任务、留给 VS 日"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
              />
            </div>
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
                        ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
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

          {/* Completion Mode (Checkbox vs Counter Task) — hidden when Subtasks exist */}
          <div className="tactical-card-elevated rounded-xl p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Hash className="h-3.5 w-3.5 text-[var(--accent-cyan)]" aria-hidden="true" />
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
                        ? 'bg-[var(--accent-cyan)] font-semibold text-slate-950'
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
                        ? 'bg-[var(--accent-cyan)] font-semibold text-slate-950'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    计次模式
                  </button>
                </div>
              )}
            </div>

            {subtaskDrafts.length + selectedAbsorbTaskIds.length > 0 ? (
              <p className="mt-2 rounded-lg border border-[var(--border-accent)]/40 bg-[var(--accent-cyan-soft)]/50 px-3 py-2 text-xs text-[var(--text-primary)]">
                当前任务包含 {subtaskDrafts.length + selectedAbsorbTaskIds.length} 项子任务，主任务完成状态由全部子任务自动推导（已隐藏主任务独立完成方式）。
              </p>
            ) : (
              completionType === 'counter' && (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <label
                    htmlFor="task-counter-target"
                    className="text-xs font-medium text-[var(--text-secondary)]"
                  >
                    目标次数
                  </label>
                  <input
                    id="task-counter-target"
                    type="number"
                    min={1}
                    max={999}
                    value={targetCountInput}
                    onChange={(event) => setTargetCountInput(event.target.value)}
                    className="w-24 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5">
                    {[2, 4, 5, 10].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTargetCountInput(String(preset))}
                        className={`rounded-md border px-2 py-1 font-mono text-xs transition ${
                          targetCountInput === String(preset)
                            ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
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
            accent="cyan"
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

          {/* Recurrence Rule */}
          <div className="tactical-card-elevated space-y-3 rounded-xl p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="task-recurrence-type"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]"
              >
                <Repeat className="h-3.5 w-3.5 text-[var(--accent-cyan)]" aria-hidden="true" />
                <span>循环规则（基于游戏日）</span>
              </label>
              <select
                id="task-recurrence-type"
                value={recurrenceType}
                onChange={(event) =>
                  setRecurrenceType(event.target.value as RecurrenceType)
                }
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
              >
                <option value="daily">每日</option>
                <option value="weekdays">每周指定星期</option>
                <option value="everyNDays">每隔 N 个游戏日（含基准日）</option>
                <option value="dayOfMonth">每月指定日期</option>
                <option value="lastDayOfMonth">每月最后一天</option>
                <option value="weekOfCycle">N 周循环第 K 周</option>
              </select>
            </div>

            {recurrenceType === 'weekdays' && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_ORDER_MON_FIRST.map((day) => {
                    const active = weekdays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleWeekday(day, weekdays, setWeekdays)}
                        className={`h-8 w-10 rounded-lg border text-xs font-semibold transition ${
                          active
                            ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                        }`}
                      >
                        周{WEEKDAY_SHORT_LABELS[day]}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setWeekdays([1, 2, 3, 4, 5, 6])}
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-secondary)] hover:text-[var(--accent-cyan)]"
                  >
                    周一至周六 (VS)
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeekdays([0])}
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-secondary)] hover:text-[var(--accent-cyan)]"
                  >
                    仅周日 (商店)
                  </button>
                </div>
              </div>
            )}

            {recurrenceType === 'everyNDays' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="task-interval-days"
                      className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      间隔游戏日天数 (N)
                    </label>
                    <input
                      id="task-interval-days"
                      type="number"
                      min={1}
                      max={365}
                      value={intervalDaysInput}
                      onChange={(event) => setIntervalDaysInput(event.target.value)}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="task-anchor-game-day"
                      className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      基准游戏日
                    </label>
                    <input
                      id="task-anchor-game-day"
                      type="date"
                      value={anchorGameDay}
                      onChange={(event) => setAnchorGameDay(event.target.value)}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-3">
                  <span className="block text-xs font-medium text-[var(--text-secondary)]">
                    快速设定今日处于循环的第几天（第 1 天 = 今日触发）
                  </span>

                  {parsedIntervalDays <= 14 ? (
                    <div
                      role="group"
                      aria-label="今日所处循环天数"
                      className="flex flex-wrap gap-1.5"
                    >
                      {Array.from(
                        { length: parsedIntervalDays },
                        (_, idx) => idx + 1,
                      ).map((day) => {
                        const selected = currentEveryNDaysPos === day;
                        return (
                          <button
                            key={day}
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                              setAnchorGameDay(
                                computeAnchorGameDayForCycleDay(
                                  currentGameDay,
                                  day,
                                  parsedIntervalDays,
                                ),
                              )
                            }
                            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                              selected
                                ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                            }`}
                          >
                            {day === 1 ? '第 1 天 · 今日触发' : `第 ${day} 天`}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        htmlFor="task-every-n-current-day"
                        className="text-xs text-[var(--text-secondary)]"
                      >
                        今天是本周期第
                      </label>
                      <input
                        id="task-every-n-current-day"
                        type="number"
                        min={1}
                        max={parsedIntervalDays}
                        value={currentEveryNDaysPos}
                        onChange={(event) => {
                          const parsed = Number.parseInt(event.target.value, 10);
                          if (Number.isInteger(parsed)) {
                            setAnchorGameDay(
                              computeAnchorGameDayForCycleDay(
                                currentGameDay,
                                parsed,
                                parsedIntervalDays,
                              ),
                            );
                          }
                        }}
                        className="w-20 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                      />
                      <span className="text-xs text-[var(--text-muted)]">
                        / {parsedIntervalDays} 天
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setAnchorGameDay(
                            computeAnchorGameDayForCycleDay(
                              currentGameDay,
                              1,
                              parsedIntervalDays,
                            ),
                          )
                        }
                        className="rounded-lg border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-cyan)] transition hover:brightness-110"
                      >
                        设为今日触发（第 1 天）
                      </button>
                    </div>
                  )}

                  <p className="text-[11px] text-[var(--text-muted)]">
                    今日 ({currentGameDay}) 为本周期第{' '}
                    <span className="font-mono font-semibold text-[var(--accent-cyan)]">
                      {currentEveryNDaysPos} / {parsedIntervalDays}
                    </span>{' '}
                    天 ·{' '}
                    {daysUntilNextEveryNTrigger === 0 ? (
                      <span className="font-semibold text-[var(--accent-emerald)]">
                        今日生效
                      </span>
                    ) : (
                      <span>
                        距下次触发还有{' '}
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          {daysUntilNextEveryNTrigger}
                        </span>{' '}
                        天
                      </span>
                    )}
                  </p>
                </div>
              </div>
            )}

            {recurrenceType === 'dayOfMonth' && (
              <div className="flex items-center gap-3">
                <label
                  htmlFor="task-day-of-month"
                  className="text-xs font-medium text-[var(--text-secondary)]"
                >
                  每月第几日 (1 ~ 31)
                </label>
                <input
                  id="task-day-of-month"
                  type="number"
                  min={1}
                  max={31}
                  value={dayOfMonthInput}
                  onChange={(event) => setDayOfMonthInput(event.target.value)}
                  className="w-24 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                />
              </div>
            )}

            {recurrenceType === 'lastDayOfMonth' && (
              <p className="text-xs text-[var(--text-secondary)]">
                自动兼容每月 28 / 29（闰年）/ 30 / 31 日（例如荣耀商店每月最后一天清仓）。
              </p>
            )}

            {recurrenceType === 'weekOfCycle' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label
                    htmlFor="task-cycle-weeks"
                    className="text-xs font-medium text-[var(--text-secondary)]"
                  >
                    循环总周数 (N)
                  </label>
                  <input
                    id="task-cycle-weeks"
                    type="number"
                    min={2}
                    max={12}
                    value={cycleWeeksInput}
                    onChange={(event) => setCycleWeeksInput(event.target.value)}
                    className="w-20 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCycleWeeksInput('2');
                        setActiveWeeks([1]);
                      }}
                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--accent-cyan)]"
                    >
                      2 周循环
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCycleWeeksInput('3');
                        setActiveWeeks([1]);
                      }}
                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--accent-cyan)]"
                    >
                      3 周循环（风暴竞技场）
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCycleWeeksInput('3');
                        setActiveWeeks([2, 3]);
                      }}
                      className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--accent-cyan)]"
                    >
                      3 周循环第 2–3 周（3v3 乱斗）
                    </button>
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    生效周次（可多选）
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from({ length: parsedCycleWeeks }, (_, idx) => idx + 1).map(
                      (week) => {
                        const selected = activeWeeks.includes(week);
                        return (
                          <button
                            key={week}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => toggleActiveCycleWeek(week)}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                              selected
                                ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                            }`}
                          >
                            第 {week} 周
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    限定星期（可选，不选则整周每天生效）
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAY_ORDER_MON_FIRST.map((day) => {
                      const active = cycleWeekdays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            toggleWeekday(day, cycleWeekdays, setCycleWeekdays)
                          }
                          className={`h-7 w-9 rounded-md border text-[11px] font-semibold transition ${
                            active
                              ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:border-[var(--border-accent)]'
                          }`}
                        >
                          周{WEEKDAY_SHORT_LABELS[day]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Independent Per-Task Cycle Anchor Switch & Quick Position Picker */}
                <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 p-3">
                  <label className="flex cursor-pointer items-center justify-between gap-2">
                    <div>
                      <span className="block text-xs font-semibold text-[var(--text-primary)]">
                        开启任务独立循环
                      </span>
                      <span className="block text-[11px] text-[var(--text-muted)]">
                        开启后使用本任务专属循环基准，不受顶部「设置」中全局基准周影响
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={independentCycleEnabled}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        if (checked) {
                          setIndependentCurrentWeek(globalCycleWeekPreview);
                        }
                        setIndependentCycleEnabled(checked);
                      }}
                      aria-label="开启任务独立循环"
                      className="h-4 w-4 shrink-0 accent-[var(--accent-cyan)]"
                    />
                  </label>

                  {independentCycleEnabled && (
                    <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
                      <span className="block text-xs font-medium text-[var(--text-secondary)]">
                        快速设定本周所处循环位置
                      </span>
                      <div
                        role="group"
                        aria-label="本周所处独立循环周次"
                        className="flex flex-wrap gap-1.5"
                      >
                        {Array.from(
                          { length: parsedCycleWeeks },
                          (_, idx) => idx + 1,
                        ).map((week) => {
                          const selected = clampedIndependentWeek === week;
                          return (
                            <button
                              key={week}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => setIndependentCurrentWeek(week)}
                              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                                selected
                                  ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                              }`}
                            >
                              本周设为第 {week} 周
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <p className="text-[11px] text-[var(--text-muted)]">
                    {independentCycleEnabled
                      ? `独立基准周一：${computedIndependentAnchorWeek}`
                      : `全局基准周起始日：${cycleAnchorWeekStart}`}
                    {' · '}今日 ({currentGameDay}) 位于当前 {parsedCycleWeeks} 周循环的
                    <span className="mx-1 font-semibold text-[var(--accent-cyan)]">
                      第 {currentCycleWeekPreview} 周
                    </span>
                    ·{' '}
                    <span
                      className={
                        isWeekOfCycleActiveToday
                          ? 'font-semibold text-[var(--accent-emerald)]'
                          : 'font-semibold text-[var(--text-secondary)]'
                      }
                    >
                      {isWeekOfCycleActiveToday ? '今日生效' : '今日不生效'}
                    </span>
                    {!independentCycleEnabled && '（可在顶部「设置」中校准全局基准周）'}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Optional Daily Time Window */}
          <div className="tactical-card-elevated space-y-3 rounded-xl p-3.5">
            <label className="flex cursor-pointer items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Clock className="h-3.5 w-3.5 text-[var(--accent-amber)]" aria-hidden="true" />
                <span>启用每日时段窗口（服务器时间 UTC-2）</span>
              </span>
              <input
                type="checkbox"
                checked={timeWindowEnabled}
                onChange={(event) => setTimeWindowEnabled(event.target.checked)}
                className="h-4 w-4 accent-[var(--accent-cyan)]"
              />
            </label>

            {timeWindowEnabled && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="task-window-start"
                      className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      开始时间（服务器）
                    </label>
                    <input
                      id="task-window-start"
                      type="time"
                      value={startTime}
                      onChange={(event) => setStartTime(event.target.value)}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="task-window-end"
                      className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      结束时间（服务器）
                    </label>
                    <input
                      id="task-window-end"
                      type="time"
                      value={endTime}
                      onChange={(event) => setEndTime(event.target.value)}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                    />
                  </div>
                </div>

                {timeWindowPreview ? (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    双时区预览：
                    <span className="font-mono font-semibold text-[var(--text-primary)]">
                      {timeWindowPreview.serverRangeLabel} 服
                    </span>
                    {' / '}
                    <span className="font-mono font-semibold text-[var(--accent-cyan)]">
                      {timeWindowPreview.localRangeLabel} 本地
                    </span>
                    {' · 当前状态：'}
                    <span className="font-semibold text-[var(--accent-amber)]">
                      {timeWindowPreview.statusLabel}
                    </span>
                  </p>
                ) : (
                  <p className="text-[11px] text-[var(--accent-rose)]">
                    结束时间必须晚于开始时间。
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Optional Effective Date Range */}
          <div className="tactical-card-elevated space-y-3 rounded-xl p-3.5">
            <label className="flex cursor-pointer items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Calendar className="h-3.5 w-3.5 text-[var(--accent-emerald)]" aria-hidden="true" />
                <span>启用生效日期区间（游戏日）</span>
              </span>
              <input
                type="checkbox"
                checked={effectiveRangeEnabled}
                onChange={(event) => setEffectiveRangeEnabled(event.target.checked)}
                className="h-4 w-4 accent-[var(--accent-cyan)]"
              />
            </label>

            {effectiveRangeEnabled && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="task-effective-start"
                    className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    生效开始日期（可选）
                  </label>
                  <input
                    id="task-effective-start"
                    type="date"
                    value={startGameDay}
                    onChange={(event) => setStartGameDay(event.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="task-effective-end"
                    className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    生效结束日期（可选）
                  </label>
                  <input
                    id="task-effective-end"
                    type="date"
                    value={endGameDay}
                    onChange={(event) => setEndGameDay(event.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Task Icon / Tactical Badge / Custom Image */}
          <div>
            <span className="mb-2 block text-xs font-semibold text-[var(--text-primary)]">
              任务图标 / 战术徽章 / 自定义图片
            </span>
            <div
              role="tablist"
              aria-label="任务图标来源切换"
              className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-1 sm:grid-cols-4"
            >
              <button
                type="button"
                role="tab"
                aria-selected={iconTab === 'tactical'}
                onClick={() => setIconTab('tactical')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  iconTab === 'tactical'
                    ? 'bg-[var(--accent-cyan)] font-semibold text-slate-950'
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
                    ? 'bg-[var(--accent-cyan)] font-semibold text-slate-950'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Lucide</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={iconTab === 'url'}
                onClick={() => setIconTab('url')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  iconTab === 'url'
                    ? 'bg-[var(--accent-cyan)] font-semibold text-slate-950'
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
                    ? 'bg-[var(--accent-cyan)] font-semibold text-slate-950'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>本地上传</span>
              </button>
            </div>

            {iconTab === 'tactical' && (
              <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
                {TACTICAL_BADGES.map((badge) => {
                  const selected = tacticalBadgeId === badge.id;
                  return (
                    <button
                      key={badge.id}
                      type="button"
                      onClick={() => setTacticalBadgeId(badge.id)}
                      aria-label={badge.label}
                      aria-pressed={selected}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center transition ${
                        selected
                          ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] ring-1 ring-[var(--accent-cyan)]/40'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] hover:border-[var(--border-accent)]'
                      }`}
                    >
                      <span
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${badge.borderClass} ${badge.bgClass} ${badge.accentClass}`}
                      >
                        <TacticalBadgeSvg badgeId={badge.id} className="h-4 w-4" />
                      </span>
                      <span className="truncate text-[10px] font-medium text-[var(--text-secondary)]">
                        {badge.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {iconTab === 'lucide' && (
              <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-8">
                {TASK_LUCIDE_ICONS.map((icon) => {
                  const selected = lucideIconId === icon.id;
                  return (
                    <button
                      key={icon.id}
                      type="button"
                      onClick={() => setLucideIconId(icon.id)}
                      aria-label={`Lucide ${icon.label}`}
                      aria-pressed={selected}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center transition ${
                        selected
                          ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                      }`}
                    >
                      <TaskLucideGlyph iconId={icon.id} className="h-4 w-4" />
                      <span className="text-[10px]">{icon.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {iconTab === 'url' && (
              <div className="mt-3 space-y-2">
                <label
                  htmlFor="task-icon-url"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  任务图片 URL
                </label>
                <input
                  id="task-icon-url"
                  type="url"
                  value={urlInput}
                  onChange={(event) => setUrlInput(event.target.value)}
                  placeholder="https://example.com/task-badge.png"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
                />
              </div>
            )}

            {iconTab === 'upload' && (
              <div className="mt-3 space-y-2">
                <label
                  htmlFor="task-icon-upload"
                  className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[var(--border-accent)] bg-[var(--bg-surface-elevated)] px-4 py-3.5 text-center transition hover:bg-[var(--bg-surface-hover)]"
                >
                  <ImageIcon className="h-5 w-5 text-[var(--accent-cyan)]" aria-hidden="true" />
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    {uploading ? '正在前端压缩任务缩略图...' : '点击选择任务图片上传'}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    自动缩放至 {AVATAR_MAX_DIMENSION}×{AVATAR_MAX_DIMENSION} 以内并压缩至 {Math.round(AVATAR_MAX_BYTES / 1024)} KB 以下
                  </span>
                </label>
                <input
                  id="task-icon-upload"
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
                  htmlFor="recurring-capture-task-pool"
                  className="cursor-pointer text-xs font-semibold text-[var(--text-primary)]"
                >
                  同时收录到公共任务池
                </label>
                <p className="text-[11px] text-[var(--text-muted)]">
                  默认开启：切换其他角色档案时可直接浏览并克隆独立副本，无需重复录入
                </p>
              </div>
              <input
                id="recurring-capture-task-pool"
                type="checkbox"
                checked={captureToTaskPool}
                onChange={(event) => setCaptureToTaskPool(event.target.checked)}
                className="h-4 w-4 shrink-0 cursor-pointer accent-[var(--accent-cyan)]"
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

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
            <div>
              {mode === 'edit' && initialTask && onTogglePause && (
                <button
                  type="button"
                  onClick={() => {
                    onTogglePause();
                    onClose();
                  }}
                  aria-label={
                    initialTask.paused
                      ? `恢复启用 ${initialTask.title}`
                      : `暂停 ${initialTask.title}`
                  }
                  className={
                    initialTask.paused
                      ? 'inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-emerald)]/45 bg-[var(--accent-emerald-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-emerald)] transition hover:brightness-110'
                      : 'inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-amber)]/45 bg-[var(--accent-amber-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-amber)] transition hover:brightness-110'
                  }
                >
                  {initialTask.paused ? (
                    <>
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>恢复启用</span>
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>暂停任务</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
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
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-cyan)] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:brightness-110 disabled:opacity-45"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{mode === 'edit' ? '保存修改' : '创建周期任务'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
