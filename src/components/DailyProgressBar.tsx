import { CheckCircle2, Target } from 'lucide-react';
import { formatServerLabel } from '../domain/avatar';
import type { GameDay } from '../domain/schedule';
import type { DailyProgress } from '../domain/types';

interface DailyProgressBarProps {
  profileName: string;
  homeServerId?: number;
  gameDay: GameDay;
  progress: DailyProgress;
}

export function DailyProgressBar({
  profileName,
  homeServerId,
  gameDay,
  progress,
}: DailyProgressBarProps) {
  const isAllDone = progress.total > 0 && progress.completed === progress.total;

  return (
    <section
      aria-label="今日进度总览"
      className={`tactical-card rounded-2xl p-5 shadow-sm transition-colors ${
        isAllDone ? 'border-[var(--accent-emerald)]/50' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-9 w-9 items-center justify-center rounded-xl ${
              isAllDone
                ? 'bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                : 'bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
            }`}
          >
            {isAllDone ? (
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Target className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold tracking-wide text-[var(--text-primary)]">
                今日作战进度 · 等权统计
              </h2>
              <span className="rounded-md bg-[var(--bg-surface-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                {profileName}
                {homeServerId !== undefined ? ` · ${formatServerLabel(homeServerId)}` : ''}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {progress.total === 0
                ? `Game Day ${gameDay} · 尚未添加每日 Recurring Task`
                : isAllDone
                  ? `Game Day ${gameDay} · 今日全部每日任务已完成`
                  : `Game Day ${gameDay} · 剩余 ${progress.total - progress.completed} 项待完成`}
            </p>
          </div>
        </div>

        <div className="flex items-baseline gap-3">
          <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
            {progress.completed} / {progress.total}
          </span>
          <span
            className={`font-mono text-2xl font-extrabold tabular-nums ${
              isAllDone ? 'text-[var(--accent-emerald)]' : 'text-[var(--accent-cyan)]'
            }`}
          >
            {progress.percentage}%
          </span>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="今日任务进度"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percentage}
        className="mt-4 h-3 w-full overflow-hidden rounded-full bg-[var(--bg-surface-elevated)] p-0.5"
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            isAllDone
              ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
              : 'bg-gradient-to-r from-cyan-500 to-sky-400'
          }`}
          style={{ width: `${progress.percentage}%` }}
        />
      </div>
    </section>
  );
}
