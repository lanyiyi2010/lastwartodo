import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Download,
  DownloadCloud,
  Plus,
  Radar,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { formatServerLabel, parseServerId } from '../domain/avatar';
import {
  SERVER_EXCHANGE_FILENAME,
  buildServerExchangeRequestPayload,
  evaluateServerSnapshot,
  evaluateWatchedServersRadar,
  formatWatchedServerSpec,
  getArmsRaceSchedule,
  getBiWeeklyEventSchedule,
  getServerGameDay,
  getVsDailyTheme,
  parseWatchedServerExpression,
  type ScopedServerSyncResult,
  watchedServerSpecKey,
} from '../domain/serverIntelligence';
import type { ServerExchangePublishResult } from '../domain/sync';
import type {
  BiWeeklyCalibration,
  Profile,
  ScopedServerRecord,
  ServerManualCalibration,
  ShinyDayOffset,
  WatchedServerSpec,
} from '../domain/types';

export interface ServerIntelligencePanelProps {
  profile: Profile;
  now: Date;
  localTimeZone?: string;
  scopedServers: Readonly<Record<string, ScopedServerRecord>>;
  scopedTargetServerIds: readonly number[];
  defaultBiWeeklyCalibration?: BiWeeklyCalibration;
  lastServerSyncAt?: string;
  lastExchangeRequestedAt?: string;
  gistConnected: boolean;
  isPublishingExchange: boolean;
  isPullingExchange: boolean;
  publishFeedback: ServerExchangePublishResult | null;
  syncFeedback: ScopedServerSyncResult | null;
  inModal?: boolean;
  onToggleCollapse?: () => void;
  onPublishServerExchange: () => void;
  onPullServerExchange: () => void;
  onImportLocalExchangeJson: (rawJson: string) => void;
  onOpenSyncBackup?: () => void;
  onAddWatchedServers: (specs: WatchedServerSpec[]) => void;
  onRemoveWatchedServer: (index: number) => void;
  onSaveManualCalibration: (
    serverId: number,
    calibration: ServerManualCalibration,
  ) => void;
  onClearManualCalibration: (serverId: number) => void;
  onFlipBiWeeklyCycle: (serverId: number | undefined) => void;
  onOpenEditActiveProfile: () => void;
}

const SHINY_OFFSET_OPTIONS: readonly {
  offset: ShinyDayOffset;
  label: string;
  sublabel: string;
}[] = [
  { offset: 0, label: '今日', sublabel: '今天有闪亮任务' },
  { offset: 1, label: '明天', sublabel: '明天触发闪亮任务' },
  { offset: 2, label: '后天', sublabel: '后天触发闪亮任务' },
];

function formatSyncTimestamp(iso: string, localTimeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: localTimeZone,
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(date);
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export function ServerIntelligencePanel({
  profile,
  now,
  localTimeZone,
  scopedServers,
  scopedTargetServerIds,
  defaultBiWeeklyCalibration,
  lastServerSyncAt,
  lastExchangeRequestedAt,
  gistConnected,
  isPublishingExchange,
  isPullingExchange,
  publishFeedback,
  syncFeedback,
  inModal = false,
  onToggleCollapse,
  onPublishServerExchange,
  onPullServerExchange,
  onImportLocalExchangeJson,
  onOpenSyncBackup,
  onAddWatchedServers,
  onRemoveWatchedServer,
  onSaveManualCalibration,
  onClearManualCalibration,
  onFlipBiWeeklyCycle,
  onOpenEditActiveProfile,
}: ServerIntelligencePanelProps) {
  const isCollapsed = inModal
    ? false
    : Boolean(profile.preferences.collapsedPanels.serverIntelligence);
  const scopedTargetCount = scopedTargetServerIds.length;
  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const [localExportNotice, setLocalExportNotice] = useState<string | null>(null);

  const [watchedInput, setWatchedInput] = useState('');
  const [watchedError, setWatchedError] = useState<string | null>(null);

  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const [calibrationServerInput, setCalibrationServerInput] = useState(
    profile.homeServerId !== undefined ? String(profile.homeServerId) : '',
  );
  const [calibrationMode, setCalibrationMode] = useState<'createdGameDay' | 'shinyOffset'>(
    'shinyOffset',
  );
  const [calibrationCreatedDate, setCalibrationCreatedDate] = useState('');
  const [calibrationShinyOffset, setCalibrationShinyOffset] = useState<ShinyDayOffset>(0);
  const [calibrationError, setCalibrationError] = useState<string | null>(null);
  const [calibrationNotice, setCalibrationNotice] = useState<string | null>(null);

  const serverGameDay = useMemo(() => getServerGameDay(now), [now]);

  const homeSnapshot = useMemo(
    () =>
      profile.homeServerId !== undefined
        ? evaluateServerSnapshot(
            profile.homeServerId,
            scopedServers[String(profile.homeServerId)],
            now,
          )
        : null,
    [profile.homeServerId, scopedServers, now],
  );

  const activeBiWeeklyCalibration =
    profile.homeServerId !== undefined
      ? scopedServers[String(profile.homeServerId)]?.biWeeklyCalibration
      : defaultBiWeeklyCalibration;

  const biWeekly = useMemo(
    () =>
      getBiWeeklyEventSchedule(serverGameDay, homeSnapshot?.createdGameDay, {
        calibration: activeBiWeeklyCalibration,
      }),
    [serverGameDay, homeSnapshot?.createdGameDay, activeBiWeeklyCalibration],
  );

  const vsTheme = useMemo(() => getVsDailyTheme(serverGameDay), [serverGameDay]);

  const armsRace = useMemo(
    () => getArmsRaceSchedule(now, { localTimeZone }),
    [now, localTimeZone],
  );

  const radar = useMemo(
    () => evaluateWatchedServersRadar(profile.watchedServers, scopedServers, now),
    [profile.watchedServers, scopedServers, now],
  );

  // Open manual calibration drawer automatically when pull/import fails due to parse or network error
  useEffect(() => {
    if (
      syncFeedback &&
      !syncFeedback.ok &&
      (syncFeedback.errorCode === 'parse_error' ||
        syncFeedback.errorCode === 'network_error')
    ) {
      setCalibrationOpen(true);
      setCalibrationServerInput((prev) => {
        if (prev.trim()) {
          return prev;
        }
        const fallbackId = profile.homeServerId ?? radar.uncalibratedIds[0];
        return fallbackId !== undefined ? String(fallbackId) : prev;
      });
    }
    // Only auto-open/prefill when a new syncFeedback arrives, never while the user is editing the input
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncFeedback]);

  const handleExportLocalRequestJson = () => {
    if (scopedTargetServerIds.length === 0) {
      setLocalExportNotice('请先设置本服编号或添加至少一个关注服务器，再导出查询清单。');
      return;
    }
    const payload = buildServerExchangeRequestPayload(scopedTargetServerIds, now);
    const json = `${JSON.stringify(payload, null, 2)}\n`;
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = SERVER_EXCHANGE_FILENAME;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setLocalExportNotice(
      `已导出 ${SERVER_EXCHANGE_FILENAME}（含 ${scopedTargetServerIds.length} 个目标服）。本地运行 Skill 填充后点击「导入本地 JSON」即可同步。`,
    );
  };

  const handleLocalFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    try {
      const text =
        typeof file.text === 'function'
          ? await file.text()
          : await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result ?? ''));
              reader.onerror = () =>
                reject(reader.error ?? new Error('FileReader error'));
              reader.readAsText(file);
            });
      setLocalExportNotice(null);
      onImportLocalExchangeJson(text);
    } catch {
      setLocalExportNotice('读取所选 JSON 文件失败，请重试。');
    }
  };

  // Keep default calibration server synced when switching profiles if user hasn't typed a custom one
  useEffect(() => {
    setCalibrationServerInput(
      profile.homeServerId !== undefined ? String(profile.homeServerId) : '',
    );
    setCalibrationError(null);
    setCalibrationNotice(null);
  }, [profile.id, profile.homeServerId]);

  const parsedCalibrationServerId = parseServerId(calibrationServerInput);
  const existingCalibrationRecord =
    parsedCalibrationServerId !== undefined
      ? scopedServers[String(parsedCalibrationServerId)]
      : undefined;

  const openCalibrationForServer = (serverId?: number) => {
    if (serverId !== undefined) {
      setCalibrationServerInput(String(serverId));
      const existing = scopedServers[String(serverId)];
      if (existing?.manualCalibration?.mode === 'createdGameDay') {
        setCalibrationMode('createdGameDay');
        setCalibrationCreatedDate(existing.manualCalibration.createdGameDay);
      } else if (existing?.manualCalibration?.mode === 'shinyOffset') {
        setCalibrationMode('shinyOffset');
        setCalibrationShinyOffset(existing.manualCalibration.offsetDays);
      }
    }
    setCalibrationError(null);
    setCalibrationNotice(null);
    setCalibrationOpen(true);
  };

  const handleWatchedSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = watchedInput.trim();
    if (!trimmed) {
      return;
    }
    const { specs, invalidTokens } = parseWatchedServerExpression(trimmed);
    if (specs.length > 0) {
      onAddWatchedServers(specs);
      setWatchedInput('');
    }
    if (invalidTokens.length > 0) {
      setWatchedError(
        `以下服务器格式无法识别或区间超过 200 服：${invalidTokens.join('、')}`,
      );
    } else {
      setWatchedError(null);
    }
  };

  const handleCalibrationSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const serverId = parseServerId(calibrationServerInput);
    if (serverId === undefined) {
      setCalibrationError('请输入有效的服务器编号（例如 105 或 #105）。');
      return;
    }

    const nowIso = now.toISOString();
    if (calibrationMode === 'createdGameDay') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(calibrationCreatedDate)) {
        setCalibrationError('请选择有效的服务器开服日期（YYYY-MM-DD）。');
        return;
      }
      onSaveManualCalibration(serverId, {
        mode: 'createdGameDay',
        createdGameDay: calibrationCreatedDate,
        updatedAt: nowIso,
      });
      setCalibrationError(null);
      setCalibrationNotice(
        `已保存 ${formatServerLabel(serverId)} 开服日期校准（${calibrationCreatedDate}），优先于同步数据。`,
      );
      return;
    }

    onSaveManualCalibration(serverId, {
      mode: 'shinyOffset',
      anchorGameDay: serverGameDay,
      offsetDays: calibrationShinyOffset,
      updatedAt: nowIso,
    });
    setCalibrationError(null);
    const label =
      SHINY_OFFSET_OPTIONS.find((opt) => opt.offset === calibrationShinyOffset)?.label ??
      '';
    setCalibrationNotice(
      `已保存 ${formatServerLabel(serverId)} 的闪亮任务校准（${label}），优先于同步数据。`,
    );
  };

  const quickCalibrationIds = useMemo(() => {
    const ids = new Set<number>();
    if (profile.homeServerId !== undefined) {
      ids.add(profile.homeServerId);
    }
    for (const id of radar.uncalibratedIds.slice(0, 6)) {
      ids.add(id);
    }
    return [...ids];
  }, [profile.homeServerId, radar.uncalibratedIds]);

  return (
    <section
      aria-label="服务器周期情报"
      className={inModal ? 'space-y-4' : 'tactical-card rounded-2xl p-4 shadow-sm sm:p-5'}
    >
      {/* Sync & Calibration Control Header */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/85 p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {!inModal && (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]">
                <Radar className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold tracking-wide text-[var(--text-primary)]">
                  GitHub 交换文件同步 · 本地 Skill 协作
                </h2>
                {profile.homeServerId !== undefined ? (
                  <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-cyan)]">
                    {formatServerLabel(profile.homeServerId)}
                  </span>
                ) : (
                  <span className="rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-[var(--text-muted)]">
                    未设本服
                  </span>
                )}
                {homeSnapshot?.isCalibrated && (
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      homeSnapshot.shiny.isToday
                        ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    Shiny · {homeSnapshot.shiny.label}
                  </span>
                )}
                {radar.shinyToday.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-emerald-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-emerald)]">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    今日关注闪亮 {radar.shinyToday.length} 服
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                全角色待查共 {scopedTargetCount} 服（{SERVER_EXCHANGE_FILENAME}）
                {lastExchangeRequestedAt
                  ? ` · 上次发布清单 ${formatSyncTimestamp(lastExchangeRequestedAt, localTimeZone)}`
                  : ''}
                {lastServerSyncAt
                  ? ` · 上次读取同步 ${formatSyncTimestamp(lastServerSyncAt, localTimeZone)}`
                  : ' · 尚未读取同步'}
              </p>
            </div>
          </div>

          {!inModal && onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-expanded={!isCollapsed}
              aria-label={isCollapsed ? '展开服务器情报' : '收起服务器情报'}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]"
            >
              {isCollapsed ? (
                <>
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  <span>展开</span>
                </>
              ) : (
                <>
                  <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  <span>收起</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Two-step GitHub Exchange Buttons + Manual Calibration + Local JSON Fallback */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPublishServerExchange}
            disabled={isPublishingExchange || isPullingExchange}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] px-3 text-xs font-semibold text-[var(--accent-cyan)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-55"
            title={`汇总全部角色涉及的 ${scopedTargetCount} 个服务器，写入 Secret Gist 的 ${SERVER_EXCHANGE_FILENAME}`}
          >
            {isPublishingExchange ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isPublishingExchange ? '写入清单中...' : '1. 写入待查清单到 GitHub'}</span>
          </button>

          <button
            type="button"
            onClick={onPullServerExchange}
            disabled={isPullingExchange || isPublishingExchange}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--accent-emerald)]/45 bg-[var(--accent-emerald-soft)] px-3 text-xs font-semibold text-[var(--accent-emerald)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-55"
            title={`从 Secret Gist 读取本地 Skill 写回的 ${SERVER_EXCHANGE_FILENAME} 并同步`}
          >
            {isPullingExchange ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <DownloadCloud className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isPullingExchange ? '读取同步中...' : '2. 从 GitHub 读取同步结果'}</span>
          </button>

          <button
            type="button"
            onClick={() => setCalibrationOpen((prev) => !prev)}
            aria-expanded={calibrationOpen}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>手动校准</span>
          </button>

          <div className="flex flex-wrap items-center gap-1.5 border-l border-[var(--border-subtle)] pl-2">
            <button
              type="button"
              onClick={handleExportLocalRequestJson}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]"
              title="离线兜底：导出待查服务器清单 JSON"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              <span>导出本地 JSON</span>
            </button>

            <button
              type="button"
              onClick={() => localFileInputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]"
              title="离线兜底：导入本地 Skill 生成的同步结果 JSON"
            >
              <Upload className="h-3 w-3" aria-hidden="true" />
              <span>导入本地 JSON</span>
            </button>
            <input
              ref={localFileInputRef}
              type="file"
              accept=".json,application/json"
              aria-label="导入本地服务器同步 JSON 文件"
              onChange={handleLocalFileSelected}
              className="hidden"
            />
          </div>
        </div>

        {!gistConnected && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <Cloud className="h-3.5 w-3.5 text-[var(--accent-cyan)]" aria-hidden="true" />
              <span>
                尚未连接 GitHub Secret Gist：连接后即可直接读写 GitHub 交换文件，或使用右侧本地 JSON 导出/导入。
              </span>
            </span>
            {onOpenSyncBackup && (
              <button
                type="button"
                onClick={onOpenSyncBackup}
                className="shrink-0 rounded-md border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] px-2 py-0.5 font-semibold text-[var(--accent-cyan)] transition hover:brightness-110"
              >
                配置云同步 Gist
              </button>
            )}
          </div>
        )}
      </div>

      {/* Publish Request Feedback */}
      {publishFeedback && (
        <div
          role={publishFeedback.ok ? 'status' : 'alert'}
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
            publishFeedback.ok
              ? 'border-[var(--accent-cyan)]/40 bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
              : 'border-[var(--accent-amber)]/45 bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
          }`}
        >
          <div className="flex items-center gap-2">
            {publishFeedback.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {publishFeedback.ok
                ? `已将 ${publishFeedback.targetCount} 个待查服务器写入 GitHub Gist（${SERVER_EXCHANGE_FILENAME}）。请在本地运行 sync-lastwar-servers Skill，完成后点击「2. 从 GitHub 读取同步结果」。`
                : publishFeedback.message}
            </span>
          </div>
          {!publishFeedback.ok &&
            publishFeedback.errorCode === 'missing_gist_config' &&
            onOpenSyncBackup && (
              <button
                type="button"
                onClick={onOpenSyncBackup}
                className="rounded-md border border-current/40 px-2 py-0.5 font-semibold transition hover:bg-black/10"
              >
                去配置 Gist
              </button>
            )}
        </div>
      )}

      {/* Local JSON Export Notice */}
      {localExportNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] px-3 py-2 text-xs text-[var(--accent-cyan)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{localExportNotice}</span>
        </div>
      )}

      {/* Pull / Import Sync Result Feedback */}
      {syncFeedback && (
        <div
          role={syncFeedback.ok ? 'status' : 'alert'}
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
            syncFeedback.ok
              ? 'border-[var(--accent-emerald)]/40 bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
              : 'border-[var(--accent-amber)]/45 bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
          }`}
        >
          <div className="flex items-center gap-2">
            {syncFeedback.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {syncFeedback.ok
                ? `已从${syncFeedback.transport === 'gist-exchange' ? ' GitHub 交换文件' : '本地 JSON '}定向同步 ${syncFeedback.matchedCount} 个目标服务器（保留手动校准优先级）${
                    syncFeedback.fulfilledAt
                      ? ` · Skill 回写于 ${formatSyncTimestamp(syncFeedback.fulfilledAt, localTimeZone)}`
                      : ''
                  }${
                    syncFeedback.missingServerIds.length > 0
                      ? `；未匹配：${syncFeedback.missingServerIds
                          .map(formatServerLabel)
                          .join('、')}`
                      : ''
                  }`
                : syncFeedback.message}
            </span>
          </div>
          {!syncFeedback.ok &&
            syncFeedback.errorCode === 'missing_gist_config' &&
            onOpenSyncBackup && (
              <button
                type="button"
                onClick={onOpenSyncBackup}
                className="rounded-md border border-current/40 px-2 py-0.5 font-semibold transition hover:bg-black/10"
              >
                去配置 Gist
              </button>
            )}
          {!syncFeedback.ok &&
            syncFeedback.errorCode !== 'no_target_servers' &&
            syncFeedback.errorCode !== 'missing_gist_config' && (
              <button
                type="button"
                onClick={() => openCalibrationForServer(profile.homeServerId)}
                className="rounded-md border border-current/40 px-2 py-0.5 font-semibold transition hover:bg-black/10"
              >
                立即手动校准
              </button>
            )}
        </div>
      )}

      {/* Expanded Content */}
      {!isCollapsed && (
        <div className="mt-4 space-y-4">
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Home Server Intelligence Card */}
            <section
              aria-label="本服情报"
              className="tactical-card-elevated space-y-3.5 rounded-xl p-3.5 lg:col-span-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-bold tracking-wider text-[var(--text-secondary)]">
                    本服情报
                  </h3>
                  {homeSnapshot && (
                    <span className="font-mono text-xs font-bold text-[var(--accent-cyan)]">
                      {formatServerLabel(homeSnapshot.serverId)}
                    </span>
                  )}
                  {homeSnapshot?.isManuallyCalibrated && (
                    <span className="rounded bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-amber)]">
                      手动校准生效
                    </span>
                  )}
                </div>

                {homeSnapshot ? (
                  <button
                    type="button"
                    onClick={() => openCalibrationForServer(homeSnapshot.serverId)}
                    className="text-[11px] font-medium text-[var(--accent-cyan)] hover:underline"
                  >
                    校准本服
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenEditActiveProfile}
                    className="rounded-md border border-[var(--border-accent)] bg-[var(--accent-cyan-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-cyan)]"
                  >
                    配置本服编号
                  </button>
                )}
              </div>

              {/* Core Server Metrics */}
              {homeSnapshot ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2">
                    <div className="text-[10px] font-medium text-[var(--text-muted)]">
                      开服天数
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-bold text-[var(--text-primary)]">
                      {homeSnapshot.serverDay !== null
                        ? `第 ${homeSnapshot.serverDay} 天`
                        : '待同步/校准'}
                    </div>
                    {homeSnapshot.createdGameDay && (
                      <div className="font-mono text-[10px] text-[var(--text-muted)]">
                        开服 {homeSnapshot.createdGameDay}
                      </div>
                    )}
                  </div>

                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2">
                    <div className="text-[10px] font-medium text-[var(--text-muted)]">
                      当前赛季
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                      {homeSnapshot.season ? homeSnapshot.season.label : '待校准'}
                    </div>
                    {homeSnapshot.season?.isEstimated && (
                      <div className="text-[10px] text-[var(--text-muted)]">
                        按开服天数推算
                      </div>
                    )}
                  </div>

                  <div
                    className={`col-span-2 rounded-lg border px-2.5 py-2 sm:col-span-1 ${
                      homeSnapshot.shiny.isToday
                        ? 'border-[var(--accent-amber)]/50 bg-[var(--accent-amber-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    <div className="text-[10px] font-medium text-[var(--text-muted)]">
                      本服闪亮任务
                    </div>
                    <div
                      className={`mt-0.5 text-sm font-bold ${
                        homeSnapshot.shiny.isToday
                          ? 'text-[var(--accent-amber)]'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {homeSnapshot.shiny.label}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 px-3 py-2.5 text-xs text-[var(--text-secondary)]">
                  尚未给当前角色档案设置所在服务器。设置后可自动离线推算开服天数、赛季与本服闪亮任务倒计时。
                </div>
              )}

              {/* Today's VS Alliance Duel Theme */}
              <div
                aria-label="今日 VS 主题"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2"
              >
                <div className="flex items-center gap-2">
                  <Swords
                    className="h-4 w-4 text-[var(--accent-cyan)]"
                    aria-hidden="true"
                  />
                  <div>
                    <div className="text-[10px] font-medium text-[var(--text-muted)]">
                      今日 VS 联盟对决 · {vsTheme.dayLabel}
                    </div>
                    <div className="text-xs font-bold text-[var(--text-primary)]">
                      {vsTheme.nameZh}
                    </div>
                  </div>
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                    vsTheme.isPrepDay
                      ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-muted)]'
                      : 'bg-[var(--accent-cyan-soft)] text-[var(--accent-cyan)]'
                  }`}
                >
                  {vsTheme.isPrepDay ? '备战休整' : `VS 第 ${vsTheme.dayNumber} 天`}
                </span>
              </div>

              {/* Bi-Weekly Alternating Events */}
              <div aria-label="双周轮换活动" className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      双周轮换活动
                    </span>
                    {biWeekly.isFlipped && (
                      <span className="rounded bg-[var(--accent-amber-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-amber)]">
                        已手动翻转
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onFlipBiWeeklyCycle(profile.homeServerId)}
                    title="若当前显示与游戏内实际活动相反，点击手动翻转本周与下周轮换（覆盖 GitHub 同步与默认推算，再次点击可翻回）"
                    className="inline-flex h-6 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-accent)] hover:text-[var(--text-primary)]"
                  >
                    <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                    <span>翻转本周/下周</span>
                  </button>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                    <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-[var(--accent-cyan)]">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" aria-hidden="true" />
                        本周双周活动
                      </span>
                      <span className="font-mono text-[var(--text-muted)]">
                        {biWeekly.thisWeek.weekStart.slice(5)}~{biWeekly.thisWeek.weekEnd.slice(5)}
                      </span>
                    </div>
                    <ul className="mt-1.5 space-y-1 text-xs">
                      <li className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {biWeekly.thisWeek.midweekEvent.nameZh}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] ${
                            biWeekly.thisWeek.isMidweekActive
                              ? 'bg-[var(--accent-emerald-soft)] font-semibold text-[var(--accent-emerald)]'
                              : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {biWeekly.thisWeek.isMidweekActive ? '进行中 · 周三–五' : '周三–周五'}
                        </span>
                      </li>
                      <li className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {biWeekly.thisWeek.sundayEvent.nameZh}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] ${
                            biWeekly.thisWeek.isSundayActive
                              ? 'bg-[var(--accent-emerald-soft)] font-semibold text-[var(--accent-emerald)]'
                              : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {biWeekly.thisWeek.isSundayActive ? '今日 · 周日' : '周日'}
                        </span>
                      </li>
                    </ul>
                  </div>

                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-2.5">
                    <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3" aria-hidden="true" />
                        下周预告
                      </span>
                      <span className="font-mono text-[var(--text-muted)]">
                        {biWeekly.nextWeek.weekStart.slice(5)}~{biWeekly.nextWeek.weekEnd.slice(5)}
                      </span>
                    </div>
                    <ul className="mt-1.5 space-y-1 text-xs">
                      <li className="flex items-center justify-between gap-1">
                        <span className="font-medium text-[var(--text-secondary)]">
                          {biWeekly.nextWeek.midweekEvent.nameZh}
                        </span>
                        <span className="text-[10px] text-[var(--text-muted)]">周三–周五</span>
                      </li>
                      <li className="flex items-center justify-between gap-1">
                        <span className="font-medium text-[var(--text-secondary)]">
                          {biWeekly.nextWeek.sundayEvent.nameZh}
                        </span>
                        <span className="text-[10px] text-[var(--text-muted)]">周日</span>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>

              {/* 4-Hour Arms Race Current & Next Slots (Dual Timezone) */}
              <div
                aria-label="军备竞赛时段"
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-[var(--accent-amber)]" aria-hidden="true" />
                    军备竞赛 · 4 小时轮换（UTC-2 服务器 / 本地双时区）
                  </span>
                  <span className="font-mono text-[var(--accent-amber)]">
                    剩余 {armsRace.current.remainingFormatted}
                  </span>
                </div>

                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <div className="rounded-lg border border-[var(--accent-amber)]/35 bg-[var(--accent-amber-soft)]/60 px-2.5 py-2">
                    <div className="flex items-center justify-between text-[10px] font-semibold text-[var(--accent-amber)]">
                      <span>当前时段</span>
                    </div>
                    <div className="mt-0.5 text-xs font-bold text-[var(--text-primary)]">
                      {armsRace.current.themeZh}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      <span>{armsRace.current.serverRangeLabel} 服</span>
                      <span>·</span>
                      <span>{armsRace.current.localRangeLabel} 本地</span>
                    </div>
                  </div>

                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-2">
                    <div className="flex items-center justify-between text-[10px] font-semibold text-[var(--text-muted)]">
                      <span>下一时段</span>
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-[var(--text-primary)]">
                      {armsRace.next.themeZh}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      <span>{armsRace.next.serverRangeLabel} 服</span>
                      <span>·</span>
                      <span>{armsRace.next.localRangeLabel} 本地</span>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Watched Servers & Today-Only Shiny Task Radar Card */}
            <section
              aria-label="关注服务器雷达"
              className="tactical-card-elevated flex flex-col justify-between space-y-3.5 rounded-xl p-3.5 lg:col-span-5"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Watched Servers · 关注服务器
                  </h3>
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    共 {radar.totalWatchedCount} 服
                  </span>
                </div>

                {/* Flexible Add Watched Servers Form */}
                <form onSubmit={handleWatchedSubmit} className="space-y-1.5">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      aria-label="添加关注服务器"
                      value={watchedInput}
                      onChange={(e) => {
                        setWatchedInput(e.target.value);
                        if (watchedError) {
                          setWatchedError(null);
                        }
                      }}
                      placeholder="例如：105, 112-118, 204"
                      className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-cyan)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--accent-cyan)] px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:brightness-110"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      添加
                    </button>
                  </div>
                  {watchedError && (
                    <p role="alert" className="text-[11px] text-[var(--accent-rose)]">
                      {watchedError}
                    </p>
                  )}
                </form>

                {/* Removable Watched Server Chips */}
                <div
                  aria-label="已关注的服务器列表"
                  className="flex flex-wrap gap-1.5"
                >
                  {profile.watchedServers.length === 0 ? (
                    <span className="text-xs text-[var(--text-muted)]">
                      尚未添加 Watched Servers，支持输入单服或多个区间组合。
                    </span>
                  ) : (
                    profile.watchedServers.map((spec, index) => {
                      const chipLabel = formatWatchedServerSpec(spec);
                      return (
                        <span
                          key={watchedServerSpecKey(spec)}
                          className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-0.5 pl-2.5 pr-1 font-mono text-[11px] font-medium text-[var(--text-primary)]"
                        >
                          <span>{chipLabel}</span>
                          <button
                            type="button"
                            onClick={() => onRemoveWatchedServer(index)}
                            aria-label={`移除关注 ${chipLabel}`}
                            className="flex h-4 w-4 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--accent-rose-soft)] hover:text-[var(--accent-rose)]"
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </span>
                      );
                    })
                  )}
                </div>

                {/* Today-Only Shiny Task Radar */}
                <section
                  aria-label="今日闪亮任务雷达"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Sparkles
                        className="h-4 w-4 text-[var(--accent-amber)]"
                        aria-hidden="true"
                      />
                      <h4 className="text-xs font-bold text-[var(--text-primary)]">
                        今日闪亮任务雷达
                      </h4>
                    </div>
                    <span className="rounded-md bg-[var(--accent-amber-soft)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--accent-amber)]">
                      仅今日 · {radar.shinyToday.length} 服
                    </span>
                  </div>

                  {radar.totalWatchedCount === 0 ? (
                    <p className="mt-2 text-xs text-[var(--text-muted)]">
                      添加关注服务器后，此处将仅高亮今日有闪亮任务的目标服务器，方便快速规划掠夺。
                    </p>
                  ) : radar.shinyToday.length > 0 ? (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {radar.shinyToday.map((item) => (
                        <button
                          key={item.serverId}
                          type="button"
                          onClick={() => openCalibrationForServer(item.serverId)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-amber)]/50 bg-[var(--accent-amber-soft)] px-2.5 py-1.5 text-xs font-bold text-[var(--accent-amber)] transition hover:brightness-110"
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="font-mono">
                            {formatServerLabel(item.serverId)}
                          </span>
                          {item.serverDay !== null && (
                            <span className="font-mono text-[10px] opacity-80">
                              第 {item.serverDay} 天
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-[var(--text-secondary)]">
                      {radar.calibratedCount > 0
                        ? `游戏日 ${radar.serverGameDay}：已校准的 ${radar.calibratedCount} 个关注服今日均无闪亮任务。`
                        : '关注服务器尚未获取开服时间，请先写入待查清单并运行本地 Skill 后读取同步，或使用手动校准。'}
                    </p>
                  )}

                  {radar.uncalibratedIds.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-muted)]">
                      <span>
                        待校准关注服（{radar.uncalibratedIds.length}）：
                        {radar.uncalibratedIds
                          .slice(0, 5)
                          .map(formatServerLabel)
                          .join('、')}
                        {radar.uncalibratedIds.length > 5 ? ' 等' : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          openCalibrationForServer(radar.uncalibratedIds[0])
                        }
                        className="font-semibold text-[var(--accent-cyan)] hover:underline"
                      >
                        去校准
                      </button>
                    </div>
                  )}
                </section>
              </div>
            </section>
          </div>

          {/* Inline Per-Server Manual Calibration Drawer */}
          {calibrationOpen && (
            <section
              aria-label="服务器手动校准"
              className="rounded-xl border border-[var(--border-accent)] bg-[var(--bg-surface-elevated)] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-[var(--text-primary)]">
                    单服手动校准（优先级高于同步数据）
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    输入开服日期（UTC-2），或直接指定某服务器闪亮任务为今日 / 明天 / 后天。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCalibrationOpen(false)}
                  aria-label="关闭手动校准"
                  className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {quickCalibrationIds.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[var(--text-muted)]">快速选择：</span>
                  {quickCalibrationIds.map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => openCalibrationForServer(id)}
                      className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition ${
                        parsedCalibrationServerId === id
                          ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] font-semibold text-[var(--accent-cyan)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                      }`}
                    >
                      {formatServerLabel(id)}
                    </button>
                  ))}
                </div>
              )}

              <form onSubmit={handleCalibrationSubmit} className="mt-3 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="calibration-server-id"
                      className="block text-[11px] font-semibold text-[var(--text-secondary)]"
                    >
                      校准服务器编号
                    </label>
                    <input
                      id="calibration-server-id"
                      type="text"
                      aria-label="校准服务器编号"
                      value={calibrationServerInput}
                      onChange={(e) => {
                        setCalibrationServerInput(e.target.value);
                        setCalibrationError(null);
                      }}
                      placeholder="例如 105"
                      className="mt-1 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <span className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                      校准方式
                    </span>
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCalibrationMode('shinyOffset')}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                          calibrationMode === 'shinyOffset'
                            ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] font-semibold text-[var(--accent-cyan)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        直接选 Shiny 周期
                      </button>
                      <button
                        type="button"
                        onClick={() => setCalibrationMode('createdGameDay')}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                          calibrationMode === 'createdGameDay'
                            ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-soft)] font-semibold text-[var(--accent-cyan)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        输入开服日期
                      </button>
                    </div>
                  </div>
                </div>

                {calibrationMode === 'createdGameDay' ? (
                  <div>
                    <label
                      htmlFor="calibration-created-date"
                      className="block text-[11px] font-semibold text-[var(--text-secondary)]"
                    >
                      服务器开服日期（UTC-2 游戏日）
                    </label>
                    <input
                      id="calibration-created-date"
                      type="date"
                      aria-label="服务器开服日期"
                      value={calibrationCreatedDate}
                      onChange={(e) => {
                        setCalibrationCreatedDate(e.target.value);
                        setCalibrationError(null);
                      }}
                      className="mt-1 w-full max-w-xs rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-cyan)] focus:outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <span className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                      该服务器当前闪亮任务状态（以游戏日 {serverGameDay} 为基准）
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="选择闪亮任务周期"
                      className="mt-1.5 grid gap-2 sm:grid-cols-3"
                    >
                      {SHINY_OFFSET_OPTIONS.map((opt) => {
                        const selected = calibrationShinyOffset === opt.offset;
                        return (
                          <button
                            key={opt.offset}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => setCalibrationShinyOffset(opt.offset)}
                            className={`rounded-lg border px-3 py-2 text-left transition ${
                              selected
                                ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-accent)]'
                            }`}
                          >
                            <div className="text-xs font-bold">{opt.label}</div>
                            <div className="text-[10px] opacity-80">{opt.sublabel}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {calibrationError && (
                  <p role="alert" className="text-xs text-[var(--accent-rose)]">
                    {calibrationError}
                  </p>
                )}
                {calibrationNotice && (
                  <p role="status" className="text-xs text-[var(--accent-emerald)]">
                    {calibrationNotice}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-cyan)] px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:brightness-110"
                  >
                    保存手动校准
                  </button>

                  {existingCalibrationRecord?.manualCalibration &&
                    parsedCalibrationServerId !== undefined && (
                      <button
                        type="button"
                        onClick={() => {
                          onClearManualCalibration(parsedCalibrationServerId);
                          setCalibrationNotice(
                            `已清除 ${formatServerLabel(parsedCalibrationServerId)} 的手动校准，恢复使用同步数据。`,
                          );
                        }}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent-rose)] hover:text-[var(--accent-rose)]"
                      >
                        清除手动校准
                      </button>
                    )}
                </div>
              </form>
            </section>
          )}
        </div>
      )}
    </section>
  );
}
