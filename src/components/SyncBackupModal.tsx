import {
  AlertTriangle,
  Check,
  Cloud,
  Copy,
  Download,
  Eye,
  EyeOff,
  RefreshCw,
  ShieldCheck,
  Unplug,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  type GistSyncConfig,
  type SyncStatus,
  hasSyncCredentials,
  serializeSyncedState,
} from '../domain/sync';
import type { AppState } from '../domain/types';
import { formatSyncTimestamp, getSyncStatusMeta } from './syncUi';

interface SyncBackupModalProps {
  open: boolean;
  state: AppState;
  currentGameDay: string;
  localTimeZone?: string;
  config: GistSyncConfig;
  status: SyncStatus;
  feedbackMessage: string | null;
  errorMessage: string | null;
  hasConflict: boolean;
  onSaveConfig: (nextConfig: GistSyncConfig) => void;
  onSyncNow: (overrideConfig?: GistSyncConfig) => void;
  onDisconnect: () => void;
  onOpenConflictModal: () => void;
  onImportBackupJson: (
    rawJson: string,
  ) => { ok: true; summary: string } | { ok: false; error: string };
  onClose: () => void;
}

async function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('无法读取所选文件'));
    reader.readAsText(file);
  });
}

export function SyncBackupModal({
  open,
  state,
  currentGameDay,
  localTimeZone,
  config,
  status,
  feedbackMessage,
  errorMessage,
  hasConflict,
  onSaveConfig,
  onSyncNow,
  onDisconnect,
  onOpenConflictModal,
  onImportBackupJson,
  onClose,
}: SyncBackupModalProps) {
  const [tokenInput, setTokenInput] = useState(config.token);
  const [gistIdInput, setGistIdInput] = useState(config.gistId);
  const [autoSyncInput, setAutoSyncInput] = useState(config.autoSyncEnabled);
  const [showToken, setShowToken] = useState(false);
  const [copiedGistId, setCopiedGistId] = useState(false);
  const [backupSuccess, setBackupSuccess] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [configSavedNotice, setConfigSavedNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTokenInput(config.token);
    setGistIdInput(config.gistId);
    setAutoSyncInput(config.autoSyncEnabled);
  }, [config.token, config.gistId, config.autoSyncEnabled, open]);

  useEffect(() => {
    if (!open) {
      setShowToken(false);
      setBackupSuccess(null);
      setBackupError(null);
      setConfigSavedNotice(null);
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

  const connected = hasSyncCredentials(config);
  const statusMeta = getSyncStatusMeta(status);
  const StatusIcon = statusMeta.Icon;

  const buildDraftConfig = (): GistSyncConfig => {
    const trimmedGistId = gistIdInput.trim();
    const gistChanged = trimmedGistId !== config.gistId.trim();
    return {
      token: tokenInput.trim(),
      gistId: trimmedGistId,
      autoSyncEnabled: autoSyncInput,
      ...(gistChanged
        ? {}
        : {
            ...(config.lastSyncedRemoteUpdatedAt
              ? { lastSyncedRemoteUpdatedAt: config.lastSyncedRemoteUpdatedAt }
              : {}),
            ...(config.lastSyncedStateUpdatedAt
              ? { lastSyncedStateUpdatedAt: config.lastSyncedStateUpdatedAt }
              : {}),
          }),
    };
  };

  const handleSaveOnly = () => {
    const draft = buildDraftConfig();
    onSaveConfig(draft);
    setConfigSavedNotice('同步配置已保存到本机浏览器。');
  };

  const handleSyncNowClick = () => {
    setConfigSavedNotice(null);
    const draft = buildDraftConfig();
    onSyncNow(draft);
  };

  const handleCopyGistId = async () => {
    const id = gistIdInput.trim();
    if (!id) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(id);
        setCopiedGistId(true);
        window.setTimeout(() => setCopiedGistId(false), 1800);
      }
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const handleExportJson = () => {
    setBackupError(null);
    const json = serializeSyncedState(state);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const filename = `lastwar-todo-backup-${currentGameDay}.json`;
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(url);
      }
    }
    setBackupSuccess(`已导出完整备份：${filename}（不含 GitHub Token）`);
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset input value so selecting the same file again still triggers onChange
    event.target.value = '';
    if (!file) {
      return;
    }
    setBackupSuccess(null);
    setBackupError(null);
    try {
      const text = await readFileAsText(file);
      const result = onImportBackupJson(text);
      if (result.ok) {
        setBackupSuccess(`导入成功：${result.summary}`);
      } else {
        setBackupError(result.error);
      }
    } catch {
      setBackupError('读取所选备份文件失败，请重试。');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-backup-modal-title"
      onClick={onClose}
    >
      <div
        className="tactical-card flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border-b-0 shadow-2xl sm:max-h-[90vh] sm:rounded-2xl sm:border-b"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-[var(--border-subtle)] sm:hidden" />

        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3 sm:gap-3 sm:px-5 sm:py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]">
              <Cloud className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="sync-backup-modal-title"
                className="truncate text-base font-bold text-[var(--text-primary)]"
              >
                云端同步与备份
              </h2>
              <p className="truncate text-xs text-[var(--text-muted)]">
                Secret GitHub Gist 跨设备同步与本地 JSON 完整备份
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-semibold sm:px-2.5 ${statusMeta.badgeClassName}`}
            >
              <StatusIcon
                className={`h-3.5 w-3.5 ${statusMeta.spin ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{statusMeta.label}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭同步与备份弹窗"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-5 sm:py-4">
          {/* Conflict Alert Banner */}
          {hasConflict && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--accent-amber)]/50 bg-[var(--accent-amber-soft)] p-3 text-xs">
              <div className="flex items-center gap-2 text-[var(--accent-amber)]">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="font-semibold">
                  检测到云端与本机存在并发修改冲突，已暂停自动覆盖。
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenConflictModal}
                className="rounded-lg bg-[var(--accent-amber)] px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:brightness-110"
              >
                处理冲突
              </button>
            </div>
          )}

          {/* Secret GitHub Gist Section */}
          <section className="space-y-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Secret GitHub Gist 云端同步
              </h3>
              <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-emerald-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-emerald)]">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                仅本地保存 Token
              </span>
            </div>

            <p className="text-xs leading-relaxed text-[var(--text-muted)]">
              使用仅具备 <code className="rounded bg-[var(--bg-surface)] px-1 py-0.5 font-mono text-[11px] text-[var(--accent-cyan)]">gist</code> 最小权限的 GitHub Personal Access Token。Token 仅保存在当前设备浏览器中，绝不会写入 Gist 内容或导出的 JSON 备份文件。
            </p>

            {/* PAT Input */}
            <div>
              <label
                htmlFor="gist-pat-input"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                GitHub Personal Access Token (gist 权限)
              </label>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  id="gist-pat-input"
                  type={showToken ? 'text' : 'password'}
                  autoComplete="off"
                  spellCheck={false}
                  value={tokenInput}
                  onChange={(event) => setTokenInput(event.target.value)}
                  placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  aria-label={showToken ? '隐藏 Token' : '显示 Token'}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]"
                >
                  {showToken ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {/* Optional Gist ID Input */}
            <div>
              <label
                htmlFor="gist-id-input"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Secret Gist ID（可选）
              </label>
              <div className="mt-1.5 flex items-center gap-1.5">
                <input
                  id="gist-id-input"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={gistIdInput}
                  onChange={(event) => setGistIdInput(event.target.value)}
                  placeholder="留空将在首次推送时自动创建新的 Secret Gist"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
                />
                {gistIdInput.trim() && (
                  <button
                    type="button"
                    onClick={() => void handleCopyGistId()}
                    aria-label="复制 Gist ID"
                    className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]"
                  >
                    {copiedGistId ? (
                      <Check className="h-3.5 w-3.5 text-[var(--accent-emerald)]" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedGistId ? '已复制' : '复制'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Auto-Sync Toggle */}
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5">
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  本地改动自动防抖同步
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  每次编辑立即写入本地存储，并在短暂防抖后自动推送至 Secret Gist
                </div>
              </div>
              <input
                type="checkbox"
                checked={autoSyncInput}
                onChange={(event) => setAutoSyncInput(event.target.checked)}
                className="h-4 w-4 accent-[var(--accent-cyan)]"
              />
            </label>

            {/* Sync Status Details */}
            {connected && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                <div className="flex items-center justify-between">
                  <span>上次同步版本</span>
                  <span className="font-mono text-[var(--text-primary)]">
                    {formatSyncTimestamp(config.lastSyncedRemoteUpdatedAt, localTimeZone)}
                  </span>
                </div>
              </div>
            )}

            {/* Feedback / Error Notices */}
            {configSavedNotice && (
              <div className="rounded-lg border border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan-soft)] px-3 py-2 text-xs text-[var(--accent-cyan)]">
                {configSavedNotice}
              </div>
            )}
            {feedbackMessage && !errorMessage && (
              <div className="rounded-lg border border-[var(--accent-emerald)]/40 bg-[var(--accent-emerald-soft)] px-3 py-2 text-xs text-[var(--accent-emerald)]">
                {feedbackMessage}
              </div>
            )}
            {errorMessage && (
              <div
                role="alert"
                className="rounded-lg border border-[var(--accent-rose)]/40 bg-[var(--accent-rose-soft)] px-3 py-2 text-xs text-[var(--accent-rose)]"
              >
                {errorMessage}
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!tokenInput.trim() || status === 'syncing'}
                  onClick={handleSyncNowClick}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-cyan)] px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${status === 'syncing' ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{status === 'syncing' ? '正在同步…' : '立即同步'}</span>
                </button>

                <button
                  type="button"
                  disabled={!tokenInput.trim() || status === 'syncing'}
                  onClick={handleSaveOnly}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--border-accent)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  保存配置
                </button>
              </div>

              {connected && (
                <button
                  type="button"
                  onClick={() => {
                    onDisconnect();
                    setTokenInput('');
                    setGistIdInput('');
                    setConfigSavedNotice(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-rose)]/40 bg-[var(--accent-rose-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent-rose)] transition hover:brightness-110"
                >
                  <Unplug className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>断开连接</span>
                </button>
              )}
            </div>
          </section>

          {/* Local JSON Backup Section */}
          <section className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/70 p-4">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                本地 JSON 完整备份
              </h3>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                一键导出或恢复所有角色档案、任务、大目标、公共任务池、自定义模板与服务器缓存（严格排除 GitHub Token 等敏感凭证）。
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-cyan)] transition hover:brightness-110"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>导出 JSON 备份</span>
              </button>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-accent)] hover:bg-[var(--bg-surface-hover)]">
                <Upload className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                <span>导入 JSON 备份</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  aria-label="导入 JSON 备份"
                  onChange={(event) => void handleImportFile(event)}
                  className="sr-only"
                />
              </label>
            </div>

            {backupSuccess && (
              <div className="rounded-lg border border-[var(--accent-emerald)]/40 bg-[var(--accent-emerald-soft)] px-3 py-2 text-xs text-[var(--accent-emerald)]">
                {backupSuccess}
              </div>
            )}
            {backupError && (
              <div
                role="alert"
                className="rounded-lg border border-[var(--accent-rose)]/40 bg-[var(--accent-rose-soft)] px-3 py-2 text-xs text-[var(--accent-rose)]"
              >
                {backupError}
              </div>
            )}
          </section>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-accent)]"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
