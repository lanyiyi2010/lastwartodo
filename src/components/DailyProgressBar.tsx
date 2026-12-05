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
      className={`tactical-card rounded-2xl p-3.5 shadow-sm transition-colors sm:p-5 ${
        isAllDone ? 'border-[var(--accent-emerald)]/50' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2.5 sm:flex-wrap sm:gap-3">
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl sm:h-9 sm:w-9 ${
              isAllDone
                ? 'bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                : 'bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
            }`}
          >
            {isAllDone ? (
              <CheckCircle2 className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
            ) : (
              <Target className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-xs font-bold tracking-wide text-[var(--text-primary)] sm:text-sm">
                今日作战进度
                <span className="hidden sm:inline"> · 等权统计</span>
              </h2>
              <span className="hidden rounded-md bg-[var(--bg-surface-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] sm:inline-block">
                {profileName}
                {homeServerId !== undefined ? ` · ${formatServerLabel(homeServerId)}` : ''}
              </span>
            </div>
            <p className="truncate text-[11px] text-[var(--text-muted)] sm:text-xs">
              {progress.total === 0
                ? `游戏日 ${gameDay} · 尚未添加每日周期任务`
                : isAllDone
                  ? `游戏日 ${gameDay} · 今日全部每日任务已完成`
                  : `游戏日 ${gameDay} · 剩余 ${progress.total - progress.completed} 项待完成`}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-baseline gap-2 sm:gap-3">
          <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--text-secondary)] sm:px-2.5 sm:py-1 sm:text-xs">
            {progress.completed} / {progress.total}
          </span>
          <span
            className={`font-mono text-xl font-extrabold tabular-nums sm:text-2xl ${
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
        className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-elevated)] p-0.5 sm:mt-4 sm:h-3"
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
