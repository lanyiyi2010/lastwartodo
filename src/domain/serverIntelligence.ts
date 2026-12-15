import { parseServerId } from './avatar';
import {
  addGameDays,
  DEFAULT_CYCLE_ANCHOR_WEEK_START,
  diffGameDays,
  evaluateDailyTimeWindow,
  formatDurationHms,
  type GameDay,
  gameDayToUtcMs,
  getGameDayWeekday,
  getWeekStartMonday,
  isValidGameDay,
  SERVER_UTC_OFFSET_MINUTES,
  utcMsToGameDay,
} from './schedule';
import type {
  BiWeeklyCalibration,
  BiWeeklyCycleKind,
  ScopedServerRecord,
  ServerSeasonStart,
  ShinyDayOffset,
  WatchedServerSpec,
  Weekday,
} from './types';

export type { BiWeeklyCycleKind };

export const MAX_WATCHED_RANGE_SPAN = 200;

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

export type ShinyStatusKind = 'today' | 'tomorrow' | 'in_2_days' | 'unknown';

export interface ShinyStatus {
  status: ShinyStatusKind;
  daysUntilShiny: ShinyDayOffset | null;
  isToday: boolean;
  label: string;
  englishLabel: string;
}

export interface ServerSeasonInfo {
  seasonNumber: number;
  shortLabel: string;
  label: string;
  isEstimated: boolean;
}

export interface ServerSnapshot {
  serverId: number;
  serverGameDay: GameDay;
  createdGameDay: GameDay | null;
  serverDay: number | null;
  season: ServerSeasonInfo | null;
  shiny: ShinyStatus;
  isCalibrated: boolean;
  isManuallyCalibrated: boolean;
}

export function getServerGameDay(instant: Date): GameDay {
  return utcMsToGameDay(instant.getTime() + SERVER_UTC_OFFSET_MINUTES * MINUTE_MS);
}

function parseIsoToServerGameDay(iso: string | undefined): GameDay | null {
  if (!iso) {
    return null;
  }
  if (isValidGameDay(iso)) {
    return iso;
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return getServerGameDay(parsed);
}

function formatShinyStatus(daysUntilShiny: ShinyDayOffset | null): ShinyStatus {
  if (daysUntilShiny === 0) {
    return {
      status: 'today',
      daysUntilShiny: 0,
      isToday: true,
      label: '今日闪亮',
      englishLabel: 'Today',
    };
  }
  if (daysUntilShiny === 1) {
    return {
      status: 'tomorrow',
      daysUntilShiny: 1,
      isToday: false,
      label: '明天',
      englishLabel: 'Tomorrow',
    };
  }
  if (daysUntilShiny === 2) {
    return {
      status: 'in_2_days',
      daysUntilShiny: 2,
      isToday: false,
      label: '后天',
      englishLabel: 'In 2 days',
    };
  }
  return {
    status: 'unknown',
    daysUntilShiny: null,
    isToday: false,
    label: '待校准',
    englishLabel: 'Uncalibrated',
  };
}

function computeSeasonFromTimestamps(
  seasonStarts: readonly ServerSeasonStart[] | undefined,
  serverGameDay: GameDay,
): ServerSeasonInfo | null {
  if (!seasonStarts || seasonStarts.length === 0) {
    return null;
  }

  const normalized = seasonStarts
    .map((entry) => ({
      season: Math.max(0, Math.floor(entry.season)),
      startGameDay: parseIsoToServerGameDay(entry.startAt),
    }))
    .filter((entry): entry is { season: number; startGameDay: GameDay } => entry.startGameDay !== null)
    .sort((a, b) => a.startGameDay.localeCompare(b.startGameDay));

  if (normalized.length === 0) {
    return null;
  }

  let activeSeason = 0;
  for (const entry of normalized) {
    if (entry.startGameDay <= serverGameDay) {
      activeSeason = entry.season;
    }
  }

  return {
    seasonNumber: activeSeason,
    shortLabel: `S${activeSeason}`,
    label: activeSeason === 0 ? '赛季前 (S0)' : `第 ${activeSeason} 赛季 (S${activeSeason})`,
    isEstimated: false,
  };
}

function estimateSeasonFromServerDay(serverDay: number): ServerSeasonInfo {
  let seasonNumber = 0;
  if (serverDay >= 120) {
    seasonNumber = 1 + Math.floor((serverDay - 120) / 90);
  }
  return {
    seasonNumber,
    shortLabel: `S${seasonNumber}`,
    label:
      seasonNumber === 0
        ? '赛季前 (S0)'
        : `第 ${seasonNumber} 赛季 (S${seasonNumber})`,
    isEstimated: true,
  };
}

export function evaluateServerSnapshot(
  serverId: number,
  record: ScopedServerRecord | undefined,
  now: Date,
): ServerSnapshot {
  const serverGameDay = getServerGameDay(now);
  const manual = record?.manualCalibration;

  const createdGameDay =
    manual?.mode === 'createdGameDay' && isValidGameDay(manual.createdGameDay)
      ? manual.createdGameDay
      : parseIsoToServerGameDay(record?.createdAt);

  let serverDay: number | null = null;
  if (createdGameDay) {
    const diff = diffGameDays(serverGameDay, createdGameDay);
    serverDay = diff >= 0 ? diff + 1 : 0;
  }

  let daysUntilShiny: ShinyDayOffset | null = null;
  if (manual?.mode === 'shinyOffset' && isValidGameDay(manual.anchorGameDay)) {
    const shinyAnchorDay = addGameDays(manual.anchorGameDay, manual.offsetDays);
    const diff = diffGameDays(serverGameDay, shinyAnchorDay);
    const rem = ((diff % 3) + 3) % 3;
    daysUntilShiny = ((3 - rem) % 3) as ShinyDayOffset;
  } else if (serverDay !== null && serverDay >= 1) {
    const rem = (((serverDay - 1) % 3) + 3) % 3;
    daysUntilShiny = ((3 - rem) % 3) as ShinyDayOffset;
  }

  const season =
    computeSeasonFromTimestamps(record?.seasonStarts, serverGameDay) ??
    (serverDay !== null && serverDay >= 1
      ? estimateSeasonFromServerDay(serverDay)
      : null);

  const shiny = formatShinyStatus(daysUntilShiny);

  return {
    serverId,
    serverGameDay,
    createdGameDay,
    serverDay,
    season,
    shiny,
    isCalibrated: shiny.status !== 'unknown',
    isManuallyCalibrated: Boolean(manual),
  };
}

export interface BiWeeklyEventItem {
  nameEn: string;
  nameZh: string;
  daysLabel: string;
}

export interface BiWeeklyWeekSchedule {
  cycle: BiWeeklyCycleKind;
  weekStart: GameDay;
  weekEnd: GameDay;
  midweekEvent: BiWeeklyEventItem;
  sundayEvent: BiWeeklyEventItem;
  isMidweekActive: boolean;
  isSundayActive: boolean;
}

export interface BiWeeklyEventSchedule {
  thisWeek: BiWeeklyWeekSchedule;
  nextWeek: BiWeeklyWeekSchedule;
  isManuallyCalibrated: boolean;
  isFlipped: boolean;
}

export interface BiWeeklyEventOptions {
  calibration?: BiWeeklyCalibration | null;
}

const BIWEEKLY_LINEUPS: Record<
  BiWeeklyCycleKind,
  { midweekEvent: BiWeeklyEventItem; sundayEvent: BiWeeklyEventItem }
> = {
  zombie: {
    midweekEvent: {
      nameEn: 'Zombie Invasion',
      nameZh: '丧尸入侵',
      daysLabel: '周三–周五',
    },
    sundayEvent: {
      nameEn: 'Rampage Bosses',
      nameZh: '狂暴首领',
      daysLabel: '周日',
    },
  },
  general: {
    midweekEvent: {
      nameEn: "General's Trial",
      nameZh: '将军试炼',
      daysLabel: '周三–周五',
    },
    sundayEvent: {
      nameEn: 'Doomsday',
      nameZh: '末日降临',
      daysLabel: '周日',
    },
  },
};

function computeBiWeeklyCycleForMonday(
  targetMonday: GameDay,
  anchorGameDay: GameDay,
  anchorCycle: BiWeeklyCycleKind,
): BiWeeklyCycleKind {
  const anchorMonday = getWeekStartMonday(anchorGameDay);
  const diffWeeks = Math.round(diffGameDays(targetMonday, anchorMonday) / 7);
  const parity = ((diffWeeks % 2) + 2) % 2;
  if (parity === 0) {
    return anchorCycle;
  }
  return anchorCycle === 'zombie' ? 'general' : 'zombie';
}

export function getBiWeeklyEventSchedule(
  serverGameDay: GameDay,
  anchorGameDay?: GameDay | null,
  options?: BiWeeklyEventOptions,
): BiWeeklyEventSchedule {
  const thisMonday = getWeekStartMonday(serverGameDay);
  const nextMonday = addGameDays(thisMonday, 7);
  const defaultAnchor =
    anchorGameDay && isValidGameDay(anchorGameDay)
      ? anchorGameDay
      : DEFAULT_CYCLE_ANCHOR_WEEK_START;
  const defaultThisCycle = computeBiWeeklyCycleForMonday(
    thisMonday,
    defaultAnchor,
    'zombie',
  );

  const calibration = options?.calibration;
  const hasValidCalibration = Boolean(
    calibration &&
      isValidGameDay(calibration.anchorWeekStart) &&
      (calibration.cycle === 'zombie' || calibration.cycle === 'general'),
  );
  const thisCycle =
    hasValidCalibration && calibration
      ? computeBiWeeklyCycleForMonday(
          thisMonday,
          calibration.anchorWeekStart,
          calibration.cycle,
        )
      : defaultThisCycle;
  const nextCycle: BiWeeklyCycleKind = thisCycle === 'zombie' ? 'general' : 'zombie';

  const weekday = getGameDayWeekday(serverGameDay);
  const isMidweekActive = weekday === 3 || weekday === 4 || weekday === 5;
  const isSundayActive = weekday === 0;

  return {
    thisWeek: {
      cycle: thisCycle,
      weekStart: thisMonday,
      weekEnd: addGameDays(thisMonday, 6),
      ...BIWEEKLY_LINEUPS[thisCycle],
      isMidweekActive,
      isSundayActive,
    },
    nextWeek: {
      cycle: nextCycle,
      weekStart: nextMonday,
      weekEnd: addGameDays(nextMonday, 6),
      ...BIWEEKLY_LINEUPS[nextCycle],
      isMidweekActive: false,
      isSundayActive: false,
    },
    isManuallyCalibrated: hasValidCalibration,
    isFlipped: thisCycle !== defaultThisCycle,
  };
}

export interface VsDailyTheme {
  weekday: Weekday;
  dayNumber: 1 | 2 | 3 | 4 | 5 | 6 | null;
  dayLabel: string;
  nameEn: string;
  nameZh: string;
  isPrepDay: boolean;
}

const VS_THEMES_BY_WEEKDAY: Record<Weekday, VsDailyTheme> = {
  1: {
    weekday: 1,
    dayNumber: 1,
    dayLabel: '第 1 天 · 周一',
    nameEn: 'Radar Training',
    nameZh: '雷达训练',
    isPrepDay: false,
  },
  2: {
    weekday: 2,
    dayNumber: 2,
    dayLabel: '第 2 天 · 周二',
    nameEn: 'Base Expansion',
    nameZh: '基地建设',
    isPrepDay: false,
  },
  3: {
    weekday: 3,
    dayNumber: 3,
    dayLabel: '第 3 天 · 周三',
    nameEn: 'Age of Science',
    nameZh: '科技时代',
    isPrepDay: false,
  },
  4: {
    weekday: 4,
    dayNumber: 4,
    dayLabel: '第 4 天 · 周四',
    nameEn: 'Train Heroes',
    nameZh: '英雄培养',
    isPrepDay: false,
  },
  5: {
    weekday: 5,
    dayNumber: 5,
    dayLabel: '第 5 天 · 周五',
    nameEn: 'Total Mobilization',
    nameZh: '全面备战',
    isPrepDay: false,
  },
  6: {
    weekday: 6,
    dayNumber: 6,
    dayLabel: '第 6 天 · 周六',
    nameEn: 'Enemy Buster',
    nameZh: '破敌行动',
    isPrepDay: false,
  },
  0: {
    weekday: 0,
    dayNumber: null,
    dayLabel: '准备日 · 周日',
    nameEn: 'VS Prep',
    nameZh: '周日准备日',
    isPrepDay: true,
  },
};

export function getVsDailyTheme(serverGameDay: GameDay): VsDailyTheme {
  const weekday = getGameDayWeekday(serverGameDay);
  return VS_THEMES_BY_WEEKDAY[weekday];
}

export interface ArmsRaceSlotDefinition {
  startTime: string;
  endTime: string;
  themeEn: string;
  themeZh: string;
}

export const ARMS_RACE_SLOTS: readonly ArmsRaceSlotDefinition[] = [
  { startTime: '00:00', endTime: '04:00', themeEn: 'City Building', themeZh: '基地建设' },
  { startTime: '04:00', endTime: '08:00', themeEn: 'Unit Progression', themeZh: '兵种训练' },
  { startTime: '08:00', endTime: '12:00', themeEn: 'Tech Research', themeZh: '科技研究' },
  { startTime: '12:00', endTime: '16:00', themeEn: 'Drone Boost', themeZh: '无人机强化' },
  { startTime: '16:00', endTime: '20:00', themeEn: 'Hero Advancement', themeZh: '英雄进阶' },
  { startTime: '20:00', endTime: '24:00', themeEn: 'City Building', themeZh: '基地建设' },
] as const;

export interface ArmsRaceSlotSnapshot {
  slotIndex: 0 | 1 | 2 | 3 | 4 | 5;
  gameDay: GameDay;
  themeEn: string;
  themeZh: string;
  serverRangeLabel: string;
  localRangeLabel: string;
  startAt: Date;
  endAt: Date;
  msRemaining: number;
  remainingFormatted: string;
}

export interface ArmsRaceSchedule {
  current: ArmsRaceSlotSnapshot;
  next: ArmsRaceSlotSnapshot;
}

export interface ArmsRaceOptions {
  localTimeZone?: string;
}

function buildArmsRaceSlotSnapshot(
  slotIndex: 0 | 1 | 2 | 3 | 4 | 5,
  gameDay: GameDay,
  now: Date,
  localTimeZone?: string,
): ArmsRaceSlotSnapshot {
  const def = ARMS_RACE_SLOTS[slotIndex];
  const windowSnap = evaluateDailyTimeWindow(
    { startTime: def.startTime, endTime: def.endTime },
    now,
    { gameDay, localTimeZone },
  );

  if (!windowSnap) {
    throw new Error(`Invalid Arms Race slot definition at index ${slotIndex}`);
  }

  return {
    slotIndex,
    gameDay,
    themeEn: def.themeEn,
    themeZh: def.themeZh,
    serverRangeLabel: windowSnap.serverRangeLabel,
    localRangeLabel: windowSnap.localRangeLabel,
    startAt: windowSnap.startAt,
    endAt: windowSnap.endAt,
    msRemaining: windowSnap.msUntilEnd,
    remainingFormatted: formatDurationHms(windowSnap.msUntilEnd),
  };
}

export function getArmsRaceSchedule(
  now: Date,
  options: ArmsRaceOptions = {},
): ArmsRaceSchedule {
  const serverClockMs = now.getTime() + SERVER_UTC_OFFSET_MINUTES * MINUTE_MS;
  const serverDate = new Date(serverClockMs);
  const serverGameDay = utcMsToGameDay(serverClockMs);
  const serverHour = serverDate.getUTCHours();

  const currentSlotIndex = Math.floor(serverHour / 4) as 0 | 1 | 2 | 3 | 4 | 5;
  const nextSlotIndex = ((currentSlotIndex + 1) % 6) as 0 | 1 | 2 | 3 | 4 | 5;
  const nextSlotGameDay =
    currentSlotIndex === 5 ? addGameDays(serverGameDay, 1) : serverGameDay;

  const current = buildArmsRaceSlotSnapshot(
    currentSlotIndex,
    serverGameDay,
    now,
    options.localTimeZone,
  );
  const next = buildArmsRaceSlotSnapshot(
    nextSlotIndex,
    nextSlotGameDay,
    now,
    options.localTimeZone,
  );

  // Guard against floating-point edge at exact slot boundary
  if (current.msRemaining > 4 * HOUR_MS) {
    current.msRemaining = 4 * HOUR_MS;
    current.remainingFormatted = formatDurationHms(4 * HOUR_MS);
  }

  return { current, next };
}

export interface ParsedWatchedServersResult {
  specs: WatchedServerSpec[];
  invalidTokens: string[];
}

export function watchedServerSpecKey(spec: WatchedServerSpec): string {
  return spec.kind === 'single'
    ? `s:${spec.serverId}`
    : `r:${spec.startServerId}-${spec.endServerId}`;
}

export function formatWatchedServerSpec(spec: WatchedServerSpec): string {
  return spec.kind === 'single'
    ? `#${spec.serverId}`
    : `#${spec.startServerId}–${spec.endServerId}`;
}

export function deduplicateWatchedServerSpecs(
  specs: readonly WatchedServerSpec[],
): WatchedServerSpec[] {
  const seen = new Set<string>();
  const result: WatchedServerSpec[] = [];
  for (const spec of specs) {
    const key = watchedServerSpecKey(spec);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(spec);
    }
  }
  return result;
}

export function parseWatchedServerExpression(
  input: string,
): ParsedWatchedServersResult {
  const rawTokens = input
    .split(/[,，、;；\n\r\t]+/)
    .map((token) => token.trim())
    .filter(Boolean);

  const specs: WatchedServerSpec[] = [];
  const invalidTokens: string[] = [];

  for (const token of rawTokens) {
    // Support range delimiters: -, –, —, ~, ..
    const rangeMatch = /^(.+?)\s*(?:-+|–|—|~|\.\.)\s*(.+)$/.exec(token);
    if (rangeMatch) {
      const a = parseServerId(rangeMatch[1]);
      const b = parseServerId(rangeMatch[2]);
      if (a === undefined || b === undefined) {
        invalidTokens.push(token);
        continue;
      }
      const startServerId = Math.min(a, b);
      const endServerId = Math.max(a, b);
      if (endServerId - startServerId + 1 > MAX_WATCHED_RANGE_SPAN) {
        invalidTokens.push(token);
        continue;
      }
      if (startServerId === endServerId) {
        specs.push({ kind: 'single', serverId: startServerId });
      } else {
        specs.push({ kind: 'range', startServerId, endServerId });
      }
      continue;
    }

    const singleId = parseServerId(token);
    if (singleId === undefined) {
      invalidTokens.push(token);
      continue;
    }
    specs.push({ kind: 'single', serverId: singleId });
  }

  return {
    specs: deduplicateWatchedServerSpecs(specs),
    invalidTokens,
  };
}

export function expandWatchedServers(
  specs: readonly WatchedServerSpec[],
): number[] {
  const ids = new Set<number>();
  for (const spec of specs) {
    if (spec.kind === 'single') {
      ids.add(spec.serverId);
    } else {
      const start = Math.min(spec.startServerId, spec.endServerId);
      const end = Math.min(
        Math.max(spec.startServerId, spec.endServerId),
        start + MAX_WATCHED_RANGE_SPAN - 1,
      );
      for (let id = start; id <= end; id += 1) {
        ids.add(id);
      }
    }
  }
  return [...ids].sort((a, b) => a - b);
}

export function collectAllScopedServerIds(
  profiles: readonly {
    homeServerId?: number;
    watchedServers?: readonly WatchedServerSpec[];
  }[],
): number[] {
  const ids = new Set<number>();
  for (const profile of profiles) {
    if (profile.homeServerId !== undefined) {
      ids.add(profile.homeServerId);
    }
    if (profile.watchedServers) {
      for (const serverId of expandWatchedServers(profile.watchedServers)) {
        ids.add(serverId);
      }
    }
  }
  return [...ids].sort((a, b) => a - b);
}

export interface WatchedServersRadarResult {
  serverGameDay: GameDay;
  shinyToday: ServerSnapshot[];
  uncalibratedIds: number[];
  totalWatchedCount: number;
  calibratedCount: number;
}

export function evaluateWatchedServersRadar(
  watchedServers: readonly WatchedServerSpec[],
  scopedServers: Readonly<Record<string, ScopedServerRecord>>,
  now: Date,
): WatchedServersRadarResult {
  const serverGameDay = getServerGameDay(now);
  const allIds = expandWatchedServers(watchedServers);
  const shinyToday: ServerSnapshot[] = [];
  const uncalibratedIds: number[] = [];
  let calibratedCount = 0;

  for (const serverId of allIds) {
    const snap = evaluateServerSnapshot(
      serverId,
      scopedServers[String(serverId)],
      now,
    );
    if (!snap.isCalibrated) {
      uncalibratedIds.push(serverId);
      continue;
    }
    calibratedCount += 1;
    if (snap.shiny.isToday) {
      shinyToday.push(snap);
    }
  }

  return {
    serverGameDay,
    shinyToday,
    uncalibratedIds,
    totalWatchedCount: allIds.length,
    calibratedCount,
  };
}

export const SERVER_EXCHANGE_FILENAME = 'lastwar-server-exchange.json';
export const SERVER_EXCHANGE_SCHEMA_VERSION = 1;

export interface ServerExchangeServerEntry {
  serverId: number;
  createdAt: string;
  seasonStarts?: ServerSeasonStart[];
  source?: string;
  fetchedAt?: string;
}

export interface ServerExchangePayload {
  schemaVersion: 1;
  requestedServerIds: number[];
  requestedAt?: string;
  fulfilledAt?: string;
  source?: string;
  servers: Record<string, ServerExchangeServerEntry>;
  missingServerIds?: number[];
  notes?: string;
}

interface ParsedExchangeServer {
  serverId: number;
  createdAt: string;
  seasonStarts?: ServerSeasonStart[];
  source?: string;
  fetchedAt?: string;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeExchangeTimestamp(raw: unknown): string | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Heuristic: < 1e11 is epoch seconds, >= 1e11 is epoch ms
    const ms = Math.abs(raw) < 100_000_000_000 ? raw * 1000 : raw;
    const date = new Date(ms);
    if (
      Number.isNaN(date.getTime()) ||
      date.getUTCFullYear() < 2020 ||
      date.getUTCFullYear() > 2100
    ) {
      return null;
    }
    return date.toISOString();
  }
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (isValidGameDay(trimmed)) {
    const utcMs = gameDayToUtcMs(trimmed) - SERVER_UTC_OFFSET_MINUTES * MINUTE_MS;
    return new Date(utcMs).toISOString();
  }
  if (/^\d{10,13}$/.test(trimmed)) {
    return normalizeExchangeTimestamp(Number(trimmed));
  }
  const parsed = new Date(trimmed);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() < 2020 ||
    parsed.getUTCFullYear() > 2100
  ) {
    return null;
  }
  return parsed.toISOString();
}

function extractSeasonStartsFromObject(
  obj: Record<string, unknown>,
): ServerSeasonStart[] | undefined {
  const bySeason = new Map<number, string>();

  const registerSeason = (seasonKey: unknown, rawDate: unknown) => {
    let seasonNum: number | null = null;
    if (
      typeof seasonKey === 'number' &&
      Number.isInteger(seasonKey) &&
      seasonKey >= 1 &&
      seasonKey <= 20
    ) {
      seasonNum = seasonKey;
    } else if (typeof seasonKey === 'string') {
      const m =
        /^(?:s|season)?[_\s-]?(\d{1,2})(?:[_\s-]?(?:start|at|date|timestamp))?$/i.exec(
          seasonKey.trim(),
        );
      if (m) {
        const n = Number.parseInt(m[1], 10);
        if (n >= 1 && n <= 20) {
          seasonNum = n;
        }
      }
    }
    if (seasonNum === null) {
      return;
    }
    const iso = normalizeExchangeTimestamp(rawDate);
    if (iso) {
      bySeason.set(seasonNum, iso);
    }
  };

  const seasonList = obj.seasonStarts ?? obj.seasons;
  if (Array.isArray(seasonList)) {
    for (const item of seasonList) {
      if (isPlainRecord(item)) {
        registerSeason(
          item.season ?? item.number ?? item.id ?? item.name,
          item.startAt ?? item.start ?? item.startDate ?? item.date ?? item.timestamp,
        );
      }
    }
  } else if (isPlainRecord(seasonList)) {
    for (const [key, val] of Object.entries(seasonList)) {
      registerSeason(key, val);
    }
  }

  for (const [key, val] of Object.entries(obj)) {
    if (/^(?:s|season)\d{1,2}(?:Start|StartAt|Date|At)?$/i.test(key)) {
      registerSeason(key, val);
    }
  }

  if (bySeason.size === 0) {
    return undefined;
  }
  return [...bySeason.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([season, startAt]) => ({ season, startAt }));
}

function tryParseExchangeServerObject(
  raw: unknown,
  fallbackServerId?: number,
): ParsedExchangeServer | null {
  if (!isPlainRecord(raw)) {
    return null;
  }

  const rawId =
    raw.serverId ??
    raw.server ??
    raw.server_id ??
    raw.state ??
    raw.number ??
    raw.id ??
    fallbackServerId;
  const serverId =
    typeof rawId === 'number' || typeof rawId === 'string'
      ? parseServerId(rawId)
      : undefined;
  if (serverId === undefined) {
    return null;
  }

  const rawCreated =
    raw.createdAt ??
    raw.created_at ??
    raw.creationDate ??
    raw.creation_date ??
    raw.createdGameDay ??
    raw.created ??
    raw.startDate ??
    raw.start_date ??
    raw.openDate ??
    raw.launchDate;
  const createdAt = normalizeExchangeTimestamp(rawCreated);
  if (!createdAt) {
    return null;
  }

  const seasonStarts = extractSeasonStartsFromObject(raw);
  const source =
    typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : undefined;
  const fetchedAt = normalizeExchangeTimestamp(raw.fetchedAt ?? raw.syncedAt) ?? undefined;

  return {
    serverId,
    createdAt,
    ...(seasonStarts ? { seasonStarts } : {}),
    ...(source ? { source } : {}),
    ...(fetchedAt ? { fetchedAt } : {}),
  };
}

function collectExchangeServers(
  node: unknown,
  out: Map<number, ParsedExchangeServer>,
): void {
  if (Array.isArray(node)) {
    for (const item of node) {
      const parsed = tryParseExchangeServerObject(item);
      if (parsed) {
        out.set(parsed.serverId, parsed);
      }
    }
    return;
  }
  if (!isPlainRecord(node)) {
    return;
  }

  if ('servers' in node) {
    const serversNode = node.servers;
    if (Array.isArray(serversNode)) {
      collectExchangeServers(serversNode, out);
      return;
    }
    if (isPlainRecord(serversNode)) {
      for (const [key, val] of Object.entries(serversNode)) {
        const keyId = parseServerId(key);
        const parsed = tryParseExchangeServerObject(val, keyId);
        if (parsed) {
          out.set(parsed.serverId, parsed);
        }
      }
      return;
    }
  }

  // Fallback: direct map of { "105": { createdAt: ... } } or single server object
  const single = tryParseExchangeServerObject(node);
  if (single) {
    out.set(single.serverId, single);
    return;
  }
  for (const [key, val] of Object.entries(node)) {
    const keyId = parseServerId(key);
    if (keyId !== undefined) {
      const parsed = tryParseExchangeServerObject(val, keyId);
      if (parsed) {
        out.set(parsed.serverId, parsed);
      }
    }
  }
}

export function parseRawServerExchangeDocument(
  rawJson: string,
): ServerExchangePayload | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return null;
  }
  if (!isPlainRecord(parsed) && !Array.isArray(parsed)) {
    return null;
  }

  const serverMap = new Map<number, ParsedExchangeServer>();
  collectExchangeServers(parsed, serverMap);

  const servers: Record<string, ServerExchangeServerEntry> = {};
  for (const [id, entry] of serverMap.entries()) {
    servers[String(id)] = entry;
  }

  const root = isPlainRecord(parsed) ? parsed : {};
  const requestedServerIds = Array.isArray(root.requestedServerIds)
    ? [
        ...new Set(
          root.requestedServerIds
            .map((v) =>
              typeof v === 'number' || typeof v === 'string'
                ? parseServerId(v)
                : undefined,
            )
            .filter((v): v is number => v !== undefined),
        ),
      ].sort((a, b) => a - b)
    : [];

  const missingServerIds = Array.isArray(root.missingServerIds)
    ? [
        ...new Set(
          root.missingServerIds
            .map((v) =>
              typeof v === 'number' || typeof v === 'string'
                ? parseServerId(v)
                : undefined,
            )
            .filter((v): v is number => v !== undefined),
        ),
      ].sort((a, b) => a - b)
    : undefined;

  return {
    schemaVersion: SERVER_EXCHANGE_SCHEMA_VERSION,
    requestedServerIds,
    ...(typeof root.requestedAt === 'string' ? { requestedAt: root.requestedAt } : {}),
    ...(typeof root.fulfilledAt === 'string' ? { fulfilledAt: root.fulfilledAt } : {}),
    ...(typeof root.source === 'string' ? { source: root.source } : {}),
    servers,
    ...(missingServerIds && missingServerIds.length > 0 ? { missingServerIds } : {}),
    ...(typeof root.notes === 'string' ? { notes: root.notes } : {}),
  };
}

export function buildServerExchangeRequestPayload(
  targetServerIds: readonly number[],
  now: Date,
  existing?: ServerExchangePayload | null,
): ServerExchangePayload {
  const uniqueTargets = [...new Set(targetServerIds)].sort((a, b) => a - b);
  const preservedServers: Record<string, ServerExchangeServerEntry> = {};
  if (existing?.servers) {
    for (const id of uniqueTargets) {
      const entry = existing.servers[String(id)];
      if (entry) {
        preservedServers[String(id)] = entry;
      }
    }
  }

  return {
    schemaVersion: SERVER_EXCHANGE_SCHEMA_VERSION,
    requestedServerIds: uniqueTargets,
    requestedAt: now.toISOString(),
    ...(existing?.fulfilledAt ? { fulfilledAt: existing.fulfilledAt } : {}),
    ...(existing?.source ? { source: existing.source } : {}),
    servers: preservedServers,
    notes:
      'Run the local sync-lastwar-servers skill (or `node scripts/sync-servers.mjs`) to populate `servers` for all `requestedServerIds`, then pull in the web app.',
  };
}

export type ScopedServerSyncResult =
  | {
      ok: true;
      matchedServers: Record<string, ScopedServerRecord>;
      matchedCount: number;
      missingServerIds: number[];
      totalParsedUpstreamCount: number;
      syncedAt: string;
      requestedAt?: string;
      fulfilledAt?: string;
      transport: 'gist-exchange' | 'local-file';
    }
  | {
      ok: false;
      errorCode:
        | 'no_target_servers'
        | 'missing_gist_config'
        | 'missing_exchange_file'
        | 'unfulfilled_exchange'
        | 'network_error'
        | 'parse_error';
      message: string;
    };

export function parseServerExchangePayload(
  rawJson: string,
  targetServerIds: readonly number[],
  now: Date,
  transport: 'gist-exchange' | 'local-file' = 'local-file',
): ScopedServerSyncResult {
  const uniqueTargets = [...new Set(targetServerIds)].sort((a, b) => a - b);
  if (uniqueTargets.length === 0) {
    return {
      ok: false,
      errorCode: 'no_target_servers',
      message: '请先为角色设置所在 Server 或添加至少一个 Watched Server，再同步服务器数据。',
    };
  }

  const doc = parseRawServerExchangeDocument(rawJson);
  if (!doc) {
    return {
      ok: false,
      errorCode: 'parse_error',
      message:
        '交换文件 JSON 格式无法解析，请确认由本地 Skill 正确写入或使用下方单服手动校准。',
    };
  }

  const parsedEntries = Object.values(doc.servers);
  if (parsedEntries.length === 0) {
    return {
      ok: false,
      errorCode: 'unfulfilled_exchange',
      message: doc.requestedAt
        ? '交换文件中尚无抓取结果，请先在本地运行 sync-lastwar-servers Skill 回写数据后再点击读取。'
        : '交换文件中未包含任何有效的服务器开服记录，请检查文件内容或使用手动校准。',
    };
  }

  const syncedAt = now.toISOString();
  const matchedServers: Record<string, ScopedServerRecord> = {};
  const missingServerIds: number[] = [];

  for (const serverId of uniqueTargets) {
    const entry = doc.servers[String(serverId)];
    if (!entry) {
      missingServerIds.push(serverId);
      continue;
    }
    matchedServers[String(serverId)] = {
      serverId,
      createdAt: entry.createdAt,
      ...(entry.seasonStarts ? { seasonStarts: entry.seasonStarts } : {}),
      syncedAt: entry.fetchedAt ?? doc.fulfilledAt ?? syncedAt,
      source: entry.source === 'cpt-hedge' ? 'cpt-hedge' : 'exchange',
      updatedAt: syncedAt,
    };
  }

  return {
    ok: true,
    matchedServers,
    matchedCount: Object.keys(matchedServers).length,
    missingServerIds,
    totalParsedUpstreamCount: parsedEntries.length,
    syncedAt,
    ...(doc.requestedAt ? { requestedAt: doc.requestedAt } : {}),
    ...(doc.fulfilledAt ? { fulfilledAt: doc.fulfilledAt } : {}),
    transport,
  };
}
