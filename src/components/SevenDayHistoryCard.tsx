import {
  BarChart3,
  ChevronDown,
  ChevronRight,
  Flame,
  Trophy,
} from 'lucide-react';
import type { HistorySummary } from '../domain/store';

interface SevenDayHistoryCardProps {
  summary: HistorySummary;
  expanded?: boolean;
  inModal?: boolean;
  onToggleExpanded?: () => void;
}

export function SevenDayHistoryCard({
  summary,
  expanded = true,
  inModal = false,
  onToggleExpanded,
}: SevenDayHistoryCardProps) {
  const showBody = inModal || expanded;

  const body = (
    <div className={inModal ? 'space-y-4' : 'mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-4'}>
      {inModal && (
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold ${
              summary.currentStreak > 0
                ? 'border-[var(--accent-amber)]/45 bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-muted)]'
            }`}
          >
            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
            <span>连续达成 {summary.currentStreak} 天</span>
          </span>

          {summary.averagePercentage !== null && (
            <span className="rounded-full bg-[var(--bg-surface-elevated)] px-2.5 py-0.5 font-mono text-xs font-medium text-[var(--text-secondary)]">
              均 {summary.averagePercentage}%
            </span>
          )}
        </div>
      )}

      <div
        className="grid gap-1 sm:gap-2"
        style={{
          gridTemplateColumns: `repeat(${summary.days.length}, minmax(0, 1fr))`,
        }}
      >
        {summary.days.map((day) => {
          const isPerfect = day.hasData && day.percentage === 100;
          const barHeightPct = day.hasData
            ? Math.max(8, day.percentage)
            : 0;
          const ariaLabel = day.hasData
            ? `${day.gameDay} 完成率 ${day.percentage}% (${day.completed}/${day.total})`
            : `${day.gameDay} 无任务记录 (0/0)`;

          return (
            <div
              key={day.gameDay}
              aria-label={ariaLabel}
              title={ariaLabel}
              className={`flex flex-col items-center rounded-xl border px-1 py-1.5 transition sm:px-1.5 sm:py-2 ${
                day.isToday
                  ? 'border-[var(--border-accent)] bg-[var(--accent-cyan-soft)]/50'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]'
              }`}
            >
              <span
                className={`font-mono text-[10px] font-bold tabular-nums ${
                  isPerfect
                    ? 'text-[var(--accent-emerald)]'
                    : day.hasData
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)]'
                }`}
              >
                {day.hasData ? `${day.percentage}%` : '—'}
              </span>

              <div className="mt-1.5 flex h-16 w-full max-w-[28px] items-end justify-center rounded-md bg-[var(--bg-surface)] p-0.5">
                {day.hasData ? (
                  <div
                    className={`w-full rounded-xs transition-all duration-300 ${
                      isPerfect
                        ? 'bg-gradient-to-t from-emerald-600 to-emerald-400'
                        : day.percentage > 0
                          ? 'bg-gradient-to-t from-cyan-600 to-sky-400'
                          : 'bg-slate-500/35'
                    }`}
                    style={{ height: `${barHeightPct}%` }}
                  />
                ) : (
                  <div className="h-1 w-full rounded-xs bg-[var(--border-subtle)]" />
                )}
              </div>

              <span
                className={`mt-1.5 font-mono text-[10px] font-semibold ${
                  day.isToday
                    ? 'text-[var(--accent-cyan)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {day.isToday ? '今日' : day.shortLabel}
              </span>
              <span className="text-[9px] text-[var(--text-muted)]">
                {day.weekdayLabel}
              </span>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1 font-medium">
            <Trophy
              className="h-3.5 w-3.5 text-[var(--accent-emerald)]"
              aria-hidden="true"
            />
            <span>100% 满勤 {summary.perfectDaysCount} 天</span>
          </span>
          <span className="font-mono">
            7日均值：
            {summary.averagePercentage !== null
              ? `${summary.averagePercentage}%`
              : '暂无历史'}
          </span>
        </div>
        <span className="text-[10px] text-[var(--text-muted)]">
          跨游戏日 (UTC-2) 自动归档，最多保留近 7 天轻量快照
        </span>
      </div>
    </div>
  );

  if (inModal) {
    return (
      <section aria-label="近 7 天完成率历史">
        {body}
      </section>
    );
  }

  return (
    <section
      aria-label="近 7 天完成率历史"
      className="tactical-card rounded-2xl p-4 shadow-xs"
    >
      <button
        type="button"
        onClick={onToggleExpanded}
        aria-expanded={expanded}
        className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
      >
        <div className="flex flex-wrap items-center gap-2">
          {expanded ? (
            <ChevronDown
              className="h-4 w-4 text-[var(--accent-cyan)]"
              aria-hidden="true"
            />
          ) : (
            <ChevronRight
              className="h-4 w-4 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
          )}
          <BarChart3
            className="h-4 w-4 text-[var(--accent-cyan)]"
            aria-hidden="true"
          />
          <span className="text-xs font-bold tracking-wide text-[var(--text-primary)]">
            近 7 天完成率趋势
          </span>

          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${
              summary.currentStreak > 0
                ? 'border-[var(--accent-amber)]/45 bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-muted)]'
            }`}
          >
            <Flame className="h-3 w-3" aria-hidden="true" />
            <span>连续达成 {summary.currentStreak} 天</span>
          </span>

          {summary.averagePercentage !== null && (
            <span className="rounded-full bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
              均 {summary.averagePercentage}%
            </span>
          )}
        </div>

        <span className="text-[11px] text-[var(--text-muted)]">
          {expanded ? '收起图表' : '展开图表'}
        </span>
      </button>

      {showBody && body}
    </section>
  );
}
