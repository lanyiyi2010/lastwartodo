import {
  AlertTriangle,
  CloudDownload,
  CloudUpload,
  GitMerge,
  Loader2,
  X,
} from 'lucide-react';
import { useEffect } from 'react';
import {
  type SyncConflictInfo,
  summarizeAppStateForSync,
} from '../domain/sync';
import { formatSyncTimestamp } from './syncUi';

interface SyncConflictModalProps {
  conflict: SyncConflictInfo | null;
  localTimeZone?: string;
  isResolving: boolean;
  errorMessage: string | null;
  onSafeMerge: () => void;
  onPullRemote: () => void;
  onOverwriteRemote: () => void;
  onDismiss: () => void;
}

export function SyncConflictModal({
  conflict,
  localTimeZone,
  isResolving,
  errorMessage,
  onSafeMerge,
  onPullRemote,
  onOverwriteRemote,
  onDismiss,
}: SyncConflictModalProps) {
  useEffect(() => {
    if (!conflict) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isResolving) {
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [conflict, isResolving, onDismiss]);

  if (!conflict) {
    return null;
  }

  const localSummary = summarizeAppStateForSync(conflict.localState);
  const remoteSummary = summarizeAppStateForSync(conflict.remoteState);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-conflict-modal-title"
      onClick={() => {
        if (!isResolving) {
          onDismiss();
        }
      }}
    >
      <div
        className="tactical-card flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-b-0 border-[var(--accent-amber)]/50 shadow-2xl sm:max-h-[90vh] sm:rounded-2xl sm:border-b"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-[var(--border-subtle)] sm:hidden" />

        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-amber)]/50 bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="sync-conflict-modal-title"
                className="truncate text-base font-bold text-[var(--text-primary)]"
              >
                检测到同步冲突
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                本机与云端 Secret Gist 均在上次同步后发生修改，已阻止静默覆盖
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isResolving}
            onClick={onDismiss}
            aria-label="稍后处理冲突"
            className="shrink-0 rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-5 sm:py-4">
          {/* Local vs Remote Comparison Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="tactical-card-elevated rounded-xl p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--accent-cyan)]">
                本机数据 (Local)
              </span>
              <span className="font-mono text-[10px] text-[var(--text-muted)]">
                {formatSyncTimestamp(localSummary.updatedAt, localTimeZone)}
              </span>
            </div>
            <dl className="mt-2.5 space-y-1 text-xs text-[var(--text-secondary)]">
              <div className="flex justify-between">
                <dt>角色档案</dt>
                <dd className="font-mono font-semibold text-[var(--text-primary)]">
                  {localSummary.profileCount}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>任务总数</dt>
                <dd className="font-mono font-semibold text-[var(--text-primary)]">
                  {localSummary.taskCount}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>大目标</dt>
                <dd className="font-mono font-semibold text-[var(--text-primary)]">
                  {localSummary.goalCount}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>公共任务池 / 模板</dt>
                <dd className="font-mono font-semibold text-[var(--text-primary)]">
                  {localSummary.taskPoolCount} / {localSummary.customTemplateCount}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>缓存服务器</dt>
                <dd className="font-mono font-semibold text-[var(--text-primary)]">
                  {localSummary.scopedServerCount}
                </dd>
              </div>
            </dl>
          </div>

          <div className="tactical-card-elevated rounded-xl p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--accent-amber)]">
                云端 Gist (Remote)
              </span>
              <span className="font-mono text-[10px] text-[var(--text-muted)]">
                {formatSyncTimestamp(remoteSummary.updatedAt, localTimeZone)}
              </span>
            </div>
            <dl className="mt-2.5 space-y-1 text-xs text-[var(--text-secondary)]">
              <div className="flex justify-between">
                <dt>角色档案</dt>
                <dd className="font-mono font-semibold text-[var(--text-primary)]">
                  {remoteSummary.profileCount}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>任务总数</dt>
                <dd className="font-mono font-semibold text-[var(--text-primary)]">
                  {remoteSummary.taskCount}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>大目标</dt>
                <dd className="font-mono font-semibold text-[var(--text-primary)]">
                  {remoteSummary.goalCount}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>公共任务池 / 模板</dt>
                <dd className="font-mono font-semibold text-[var(--text-primary)]">
                  {remoteSummary.taskPoolCount} / {remoteSummary.customTemplateCount}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>缓存服务器</dt>
                <dd className="font-mono font-semibold text-[var(--text-primary)]">
                  {remoteSummary.scopedServerCount}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-[var(--accent-rose)]/40 bg-[var(--accent-rose-soft)] px-3 py-2 text-xs text-[var(--accent-rose)]"
          >
            {errorMessage}
          </div>
        )}

        {/* Three Resolution Actions */}
        <div className="mt-4 space-y-2.5">
          <button
            type="button"
            disabled={isResolving}
            onClick={onSafeMerge}
            className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] px-4 py-3 text-left transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <div className="flex items-center gap-3">
              {isResolving ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--accent-cyan)]" aria-hidden="true" />
              ) : (
                <GitMerge className="h-4 w-4 shrink-0 text-[var(--accent-cyan)]" aria-hidden="true" />
              )}
              <div>
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  安全合并 · 推荐
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  按实体 ID 与更新时间确定性合并两侧所有角色档案、任务、大目标、历史与服务器数据并推送至云端
                </div>
              </div>
            </div>
          </button>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={isResolving}
              onClick={onPullRemote}
              className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-3 text-left transition hover:border-[var(--accent-amber)] hover:bg-[var(--bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CloudDownload className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-amber)]" aria-hidden="true" />
              <div>
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  拉取云端 (Pull Remote)
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  放弃本机未同步改动，以云端版本为准
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={isResolving}
              onClick={onOverwriteRemote}
              className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3.5 py-3 text-left transition hover:border-[var(--accent-rose)] hover:bg-[var(--bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CloudUpload className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-rose)]" aria-hidden="true" />
              <div>
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  覆盖云端 (Overwrite Remote)
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  强制以本机数据覆盖云端 Secret Gist
                </div>
              </div>
            </button>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}
