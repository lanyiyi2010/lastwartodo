import {
  Cloud,
  CloudAlert,
  CloudOff,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import type { SyncStatus } from '../domain/sync';

export interface SyncStatusMeta {
  label: string;
  badgeClassName: string;
  buttonClassName: string;
  iconClassName: string;
  Icon: typeof CloudOff;
  spin?: boolean;
}

export function getSyncStatusMeta(status: SyncStatus): SyncStatusMeta {
  switch (status) {
    case 'synced':
      return {
        label: '已同步',
        badgeClassName:
          'border-[var(--accent-emerald)]/40 bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]',
        buttonClassName:
          'border-[var(--accent-emerald)]/35 bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)] hover:brightness-110',
        iconClassName:
          'text-[var(--accent-emerald)] hover:bg-[var(--accent-emerald-soft)]',
        Icon: Cloud,
      };
    case 'syncing':
      return {
        label: '同步中',
        badgeClassName:
          'border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]',
        buttonClassName:
          'border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]',
        iconClassName:
          'text-[var(--accent-cyan)] hover:bg-[var(--accent-cyan-soft)]',
        Icon: RefreshCw,
        spin: true,
      };
    case 'offline':
      return {
        label: '离线',
        badgeClassName:
          'border-[var(--accent-amber)]/40 bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]',
        buttonClassName:
          'border-[var(--accent-amber)]/40 bg-[var(--accent-amber-soft)] text-[var(--accent-amber)] hover:brightness-110',
        iconClassName:
          'text-[var(--accent-amber)] hover:bg-[var(--accent-amber-soft)]',
        Icon: WifiOff,
      };
    case 'conflict':
      return {
        label: '存在冲突',
        badgeClassName:
          'border-[var(--accent-amber)]/60 bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]',
        buttonClassName:
          'border-[var(--accent-amber)]/70 bg-[var(--accent-amber-soft)] text-[var(--accent-amber)] hover:brightness-110',
        iconClassName:
          'text-[var(--accent-amber)] hover:bg-[var(--accent-amber-soft)]',
        Icon: CloudAlert,
      };
    case 'error':
      return {
        label: '同步出错',
        badgeClassName:
          'border-[var(--accent-rose)]/50 bg-[var(--accent-rose-soft)] text-[var(--accent-rose)]',
        buttonClassName:
          'border-[var(--accent-rose)]/50 bg-[var(--accent-rose-soft)] text-[var(--accent-rose)] hover:brightness-110',
        iconClassName:
          'text-[var(--accent-rose)] hover:bg-[var(--accent-rose-soft)]',
        Icon: CloudAlert,
      };
    default:
      return {
        label: '未连接',
        badgeClassName:
          'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]',
        buttonClassName:
          'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]',
        iconClassName:
          'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]',
        Icon: CloudOff,
      };
  }
}

export function formatSyncTimestamp(
  iso: string | undefined,
  localTimeZone?: string,
  emptyFallback = '尚未同步',
): string {
  if (!iso) {
    return emptyFallback;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      ...(localTimeZone ? { timeZone: localTimeZone } : {}),
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('zh-CN', {
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(date);
  }
}
