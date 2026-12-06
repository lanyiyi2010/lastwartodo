import { CalendarRange, Cloud, Lock, RotateCcw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  DEFAULT_CYCLE_ANCHOR_WEEK_START,
  type GameDay,
  type GameDaySnapshot,
  computeAnchorWeekForCurrentWeek,
  formatResetOffsetLabel,
  getCycleWeekIndex,
  isValidGameDay,
} from '../domain/schedule';
import {
  MAX_RESET_OFFSET_MINUTES,
  MIN_RESET_OFFSET_MINUTES,
} from '../domain/store';

interface SettingsModalProps {
  open: boolean;
  snapshot: GameDaySnapshot;
  cycleAnchorWeekStart: GameDay;
  onChangeResetOffset: (minutes: number) => void;
  onChangeCycleAnchorWeek: (anchorGameDay: GameDay) => void;
  onOpenSyncBackup?: () => void;
  onLockAccessGate?: () => void;
  onClose: () => void;
}

const PRESET_OFFSETS = [
  { label: '标准 UTC-2 (0)', minutes: 0 },
  { label: '-1 小时', minutes: -60 },
  { label: '+1 小时', minutes: 60 },
  { label: '+2 小时', minutes: 120 },
];

export function SettingsModal({
  open,
  snapshot,
  cycleAnchorWeekStart,
  onChangeResetOffset,
  onChangeCycleAnchorWeek,
  onOpenSyncBackup,
  onLockAccessGate,
  onClose,
}: SettingsModalProps) {
  const { resetOffsetMinutes } = snapshot;
  const [inputValue, setInputValue] = useState<string>(() =>
    String(resetOffsetMinutes),
  );

  useEffect(() => {
    setInputValue(String(resetOffsetMinutes));
  }, [resetOffsetMinutes, open]);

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

  if (!open) {
    return null;
  }

  const current3WeekIndex = getCycleWeekIndex(
    snapshot.gameDay,
    3,
    cycleAnchorWeekStart,
  );
  const current2WeekIndex = getCycleWeekIndex(
    snapshot.gameDay,
    2,
    cycleAnchorWeekStart,
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        className="tactical-card flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border-b-0 shadow-2xl sm:max-h-[90vh] sm:rounded-2xl sm:border-b"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-[var(--border-subtle)] sm:hidden" />

        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <h2
              id="settings-modal-title"
              className="truncate text-base font-bold text-[var(--text-primary)]"
            >
              全局设置
            </h2>
            <p className="truncate text-xs text-[var(--text-muted)]">
              配置游戏日每日重置偏移与全局多周循环基准周
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="shrink-0 rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-5 sm:py-4">
          {/* Reset Offset Section */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="reset-offset-input"
                className="block text-sm font-medium text-[var(--text-primary)]"
              >
                自定义每日重置偏移（分钟）
              </label>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Last War 默认在服务器时间 00:00 (UTC-2) 重置。正值推迟重置，负值提前重置（范围 {MIN_RESET_OFFSET_MINUTES} ~ +{MAX_RESET_OFFSET_MINUTES} 分钟）。
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <input
                  id="reset-offset-input"
                  type="number"
                  min={MIN_RESET_OFFSET_MINUTES}
                  max={MAX_RESET_OFFSET_MINUTES}
                  step={30}
                  value={inputValue}
                  onChange={(event) => {
                    const raw = event.target.value;
                    setInputValue(raw);
                    if (raw === '' || raw === '-') {
                      return;
                    }
                    const parsed = Number(raw);
                    if (Number.isFinite(parsed)) {
                      onChangeResetOffset(parsed);
                    }
                  }}
                  onBlur={() => {
                    if (inputValue === '' || inputValue === '-') {
                      setInputValue(String(resetOffsetMinutes));
                    }
                  }}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => onChangeResetOffset(0)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>恢复默认</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {PRESET_OFFSETS.map((preset) => {
                const active = resetOffsetMinutes === preset.minutes;
                return (
                  <button
                    key={preset.minutes}
                    type="button"
                    onClick={() => onChangeResetOffset(preset.minutes)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Global Multi-Week Cycle Anchor Section */}
          <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
            <div>
              <label
                htmlFor="cycle-anchor-week-input"
                className="flex items-center gap-1.5 text-sm font-medium text-[var(--text-primary)]"
              >
                <CalendarRange className="h-4 w-4 text-[var(--accent-cyan)]" aria-hidden="true" />
                <span>多周循环基准周（第 1 周起始日）</span>
              </label>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                驱动风暴竞技场（3 周循环第 1 周）与 3v3 乱斗（3 周循环第 2–3 周）等 N 周循环任务。输入任意日期将自动对齐到该周周一游戏日（已开启任务独立循环的任务不受此处影响）。
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <input
                  id="cycle-anchor-week-input"
                  type="date"
                  value={cycleAnchorWeekStart}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (isValidGameDay(value)) {
                      onChangeCycleAnchorWeek(value);
                    }
                  }}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    onChangeCycleAnchorWeek(DEFAULT_CYCLE_ANCHOR_WEEK_START)
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>默认基准</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { week: 1, label: '本周设为第 1 周（风暴竞技场）' },
                { week: 2, label: '本周设为第 2 周（3v3 乱斗）' },
                { week: 3, label: '本周设为第 3 周（3v3 乱斗）' },
              ].map((option) => {
                const active = current3WeekIndex === option.week;
                return (
                  <button
                    key={option.week}
                    type="button"
                    onClick={() =>
                      onChangeCycleAnchorWeek(
                        computeAnchorWeekForCurrentWeek(
                          snapshot.gameDay,
                          option.week,
                          3,
                        ),
                      )
                    }
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="tactical-card-elevated rounded-xl p-3 text-xs">
            <div className="flex items-center justify-between text-[var(--text-secondary)]">
              <span>当前重置规则</span>
              <span className="font-mono font-semibold text-[var(--text-primary)]">
                {formatResetOffsetLabel(resetOffsetMinutes)}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[var(--text-secondary)]">
              <span>当前游戏日</span>
              <span className="font-mono font-semibold text-[var(--accent-cyan)]">
                {snapshot.gameDay}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[var(--text-secondary)]">
              <span>下次重置时间</span>
              <span className="font-mono font-semibold text-[var(--accent-amber)]">
                {snapshot.nextResetServerTimeLabel} 服 / {snapshot.nextResetLocalTimeLabel} 本地
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[var(--text-secondary)]">
              <span>当前循环周次</span>
              <span className="font-mono font-semibold text-[var(--text-primary)]">
                3 周循环第 {current3WeekIndex} 周 · 2 周循环第 {current2WeekIndex} 周
              </span>
            </div>
          </div>

          {onOpenSyncBackup && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3">
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  云端同步与本地备份
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  配置 Secret GitHub Gist 自动同步或导出/导入 JSON 备份
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSyncBackup();
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-cyan)] transition hover:brightness-110"
              >
                <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                <span>打开同步与备份</span>
              </button>
            </div>
          )}

          {onLockAccessGate && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3">
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  页面访问锁
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  立即锁定本机并返回空白口令验证页（公用设备离开前推荐点击）
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLockAccessGate();
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--accent-rose)]/40 bg-[var(--accent-rose-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-rose)] transition hover:brightness-110"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>锁定页面</span>
              </button>
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[var(--accent-cyan)] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:brightness-110"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
