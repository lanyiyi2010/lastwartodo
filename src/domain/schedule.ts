import type {
  DailyTimeWindow,
  EffectiveDateRange,
  RecurrenceRule,
  RecurringTask,
  Weekday,
} from './types';

export type GameDay = string;

export const SERVER_UTC_OFFSET_MINUTES = -120;
export const DEFAULT_CYCLE_ANCHOR_WEEK_START: GameDay = '2026-01-05';
export const TIME_WINDOW_CLOSING_SOON_MINUTES = 30;
export const LIMITED_DEADLINE_CRITICAL_HOURS = 6;
export const LIMITED_DEADLINE_SOON_HOURS = 24;

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const MINUTES_PER_DAY = 1440;

export const WEEKDAY_ORDER_MON_FIRST: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 0];

export const WEEKDAY_SHORT_LABELS: Record<Weekday, string> = {
  0: '日',
  1: '一',
  2: '二',
  3: '三',
  4: '四',
  5: '五',
  6: '六',
};

export interface GameDayOptions {
  resetOffsetMinutes?: number;
  localTimeZone?: string;
}

export interface GameDaySnapshot {
  gameDay: GameDay;
  resetOffsetMinutes: number;
  serverDateFormatted: string;
  serverTimeFormatted: string;
  localDateFormatted: string;
  localTimeFormatted: string;
  localTimeZoneLabel: string;
  nextResetAt: Date;
  nextResetServerTimeLabel: string;
  nextResetLocalTimeLabel: string;
  msUntilNextReset: number;
  countdownFormatted: string;
}

export interface RecurrenceEvaluationOptions {
  cycleAnchorWeekStart?: GameDay;
}

export type TimeWindowStatus = 'upcoming' | 'active' | 'closing_soon' | 'ended';

export interface TimeWindowEvaluationOptions {
  gameDay: GameDay;
  localTimeZone?: string;
  closingSoonMinutes?: number;
}

export interface TimeWindowSnapshot {
  status: TimeWindowStatus;
  statusLabel: string;
  serverRangeLabel: string;
  localRangeLabel: string;
  startAt: Date;
  endAt: Date;
  msUntilStart: number;
  msUntilEnd: number;
}

export type DeadlineUrgency = 'normal' | 'soon' | 'critical' | 'expired';

export interface LimitedDeadlineOptions {
  localTimeZone?: string;
}

export interface LimitedDeadlineSnapshot {
  isExpired: boolean;
  urgency: DeadlineUrgency;
  msRemaining: number;
  countdownLabel: string;
  serverDeadlineLabel: string;
  localDeadlineLabel: string;
  deadlineDate: Date;
}

export interface GameDayParts {
  year: number;
  month: number;
  day: number;
}

const GAME_DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_OF_DAY_PATTERN = /^(\d{2}):(\d{2})$/;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

export function parseGameDayParts(value: unknown): GameDayParts | null {
  if (typeof value !== 'string') {
    return null;
  }
  const match = GAME_DAY_PATTERN.exec(value);
  if (!match) {
    return null;
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12) {
    return null;
  }
  const maxDay = getDaysInMonth(year, month);
  if (day < 1 || day > maxDay) {
    return null;
  }
  return { year, month, day };
}

export function isValidGameDay(value: unknown): value is GameDay {
  return parseGameDayParts(value) !== null;
}

export function gameDayToUtcMs(gameDay: GameDay): number {
  const parts = parseGameDayParts(gameDay);
  if (!parts) {
    throw new Error(`Invalid GameDay: ${gameDay}`);
  }
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

export function utcMsToGameDay(utcMs: number): GameDay {
  const date = new Date(utcMs);
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function addGameDays(gameDay: GameDay, deltaDays: number): GameDay {
  return utcMsToGameDay(gameDayToUtcMs(gameDay) + Math.round(deltaDays) * DAY_MS);
}

export function diffGameDays(target: GameDay, anchor: GameDay): number {
  return Math.round((gameDayToUtcMs(target) - gameDayToUtcMs(anchor)) / DAY_MS);
}

export function getGameDayWeekday(gameDay: GameDay): Weekday {
  return new Date(gameDayToUtcMs(gameDay)).getUTCDay() as Weekday;
}

export function getWeekStartMonday(gameDay: GameDay): GameDay {
  const weekday = getGameDayWeekday(gameDay);
  const daysSinceMonday = (weekday + 6) % 7;
  return addGameDays(gameDay, -daysSinceMonday);
}

export function getCycleWeekIndex(
  gameDay: GameDay,
  cycleWeeks: number,
  anchorWeekStart: GameDay = DEFAULT_CYCLE_ANCHOR_WEEK_START,
): number {
  const safeCycle = Math.max(1, Math.floor(cycleWeeks));
  const currentMonday = getWeekStartMonday(gameDay);
  const anchorMonday = getWeekStartMonday(
    isValidGameDay(anchorWeekStart) ? anchorWeekStart : DEFAULT_CYCLE_ANCHOR_WEEK_START,
  );
  const diffWeeks = Math.round(diffGameDays(currentMonday, anchorMonday) / 7);
  return (((diffWeeks % safeCycle) + safeCycle) % safeCycle) + 1;
}

export function computeAnchorWeekForCurrentWeek(
  currentGameDay: GameDay,
  targetWeekIndex: number,
  cycleWeeks: number,
): GameDay {
  const safeCycle = Math.max(1, Math.floor(cycleWeeks));
  const clampedWeek = Math.max(1, Math.min(safeCycle, Math.round(targetWeekIndex)));
  const currentMonday = getWeekStartMonday(currentGameDay);
  return addGameDays(currentMonday, -(clampedWeek - 1) * 7);
}

export function getEveryNDaysCycleDayIndex(
  gameDay: GameDay,
  intervalDays: number,
  anchorGameDay: GameDay,
): number {
  const safeInterval = Math.max(1, Math.floor(intervalDays));
  const anchor = isValidGameDay(anchorGameDay) ? anchorGameDay : gameDay;
  const diff = diffGameDays(gameDay, anchor);
  return (((diff % safeInterval) + safeInterval) % safeInterval) + 1;
}

export function computeAnchorGameDayForCycleDay(
  currentGameDay: GameDay,
  targetDayIndex: number,
  intervalDays: number,
): GameDay {
  const safeInterval = Math.max(1, Math.floor(intervalDays));
  const clampedDay = Math.max(1, Math.min(safeInterval, Math.round(targetDayIndex)));
  return addGameDays(currentGameDay, -(clampedDay - 1));
}

export function parseTimeOfDayMinutes(value: unknown): number | null {
  if (typeof value !== 'string') {
    return null;
  }
  const match = TIME_OF_DAY_PATTERN.exec(value.trim());
  if (!match) {
    return null;
  }
  const hours = Number.parseInt(match[1], 10);
  const minutes = Number.parseInt(match[2], 10);
  if (hours === 24 && minutes === 0) {
    return MINUTES_PER_DAY;
  }
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
}

export function isValidTimeOfDay(value: unknown): value is string {
  return parseTimeOfDayMinutes(value) !== null;
}

export function isValidDailyTimeWindow(window: DailyTimeWindow | undefined): window is DailyTimeWindow {
  if (!window) {
    return false;
  }
  const startMinutes = parseTimeOfDayMinutes(window.startTime);
  const endMinutes = parseTimeOfDayMinutes(window.endTime);
  return startMinutes !== null && endMinutes !== null && startMinutes < endMinutes;
}

export function isWithinEffectiveRange(
  gameDay: GameDay,
  effectiveRange?: EffectiveDateRange,
): boolean {
  if (!effectiveRange) {
    return true;
  }
  if (
    effectiveRange.startGameDay &&
    isValidGameDay(effectiveRange.startGameDay) &&
    gameDay < effectiveRange.startGameDay
  ) {
    return false;
  }
  if (
    effectiveRange.endGameDay &&
    isValidGameDay(effectiveRange.endGameDay) &&
    gameDay > effectiveRange.endGameDay
  ) {
    return false;
  }
  return true;
}

export function matchesRecurrenceRule(
  rule: RecurrenceRule,
  gameDay: GameDay,
  options: RecurrenceEvaluationOptions = {},
): boolean {
  const parts = parseGameDayParts(gameDay);
  if (!parts) {
    return false;
  }

  switch (rule.type) {
    case 'daily':
      return true;
    case 'weekdays': {
      const weekday = getGameDayWeekday(gameDay);
      return rule.weekdays.includes(weekday);
    }
    case 'everyNDays': {
      const interval = Math.max(1, Math.floor(rule.intervalDays));
      const anchor = isValidGameDay(rule.anchorGameDay) ? rule.anchorGameDay : gameDay;
      const diff = diffGameDays(gameDay, anchor);
      return ((diff % interval) + interval) % interval === 0;
    }
    case 'dayOfMonth':
      return parts.day === Math.floor(rule.dayOfMonth);
    case 'lastDayOfMonth':
      return parts.day === getDaysInMonth(parts.year, parts.month);
    case 'weekOfCycle': {
      const cycleWeeks = Math.max(1, Math.floor(rule.cycleWeeks));
      const anchor =
        rule.anchorWeekStart && isValidGameDay(rule.anchorWeekStart)
          ? rule.anchorWeekStart
          : options.cycleAnchorWeekStart ?? DEFAULT_CYCLE_ANCHOR_WEEK_START;
      const currentCycleWeek = getCycleWeekIndex(gameDay, cycleWeeks, anchor);
      if (!rule.activeWeeks.includes(currentCycleWeek)) {
        return false;
      }
      if (rule.weekdays && rule.weekdays.length > 0) {
        return rule.weekdays.includes(getGameDayWeekday(gameDay));
      }
      return true;
    }
  }
}

export function isRecurringTaskScheduledForGameDay(
  task: Pick<RecurringTask, 'recurrence' | 'effectiveRange'>,
  gameDay: GameDay,
  options: RecurrenceEvaluationOptions = {},
): boolean {
  return (
    isWithinEffectiveRange(gameDay, task.effectiveRange) &&
    matchesRecurrenceRule(task.recurrence, gameDay, options)
  );
}

function formatWeekdaysCompact(weekdays: readonly Weekday[]): string {
  const uniqueSorted = WEEKDAY_ORDER_MON_FIRST.filter((day) => weekdays.includes(day));
  if (uniqueSorted.length === 0) {
    return '未选星期';
  }
  if (uniqueSorted.length === 7) {
    return '每天';
  }
  const monToSat: readonly Weekday[] = [1, 2, 3, 4, 5, 6];
  if (
    uniqueSorted.length === 6 &&
    monToSat.every((day, idx) => uniqueSorted[idx] === day)
  ) {
    return '周一至周六';
  }
  const monToFri: readonly Weekday[] = [1, 2, 3, 4, 5];
  if (
    uniqueSorted.length === 5 &&
    monToFri.every((day, idx) => uniqueSorted[idx] === day)
  ) {
    return '周一至周五';
  }
  if (uniqueSorted.length === 1) {
    return `周${WEEKDAY_SHORT_LABELS[uniqueSorted[0]]}`;
  }
  return `周${uniqueSorted.map((day) => WEEKDAY_SHORT_LABELS[day]).join('/')}`;
}

export function formatRecurrenceSummary(rule: RecurrenceRule): string {
  switch (rule.type) {
    case 'daily':
      return '每日';
    case 'weekdays':
      return `每周 · ${formatWeekdaysCompact(rule.weekdays)}`;
    case 'everyNDays':
      return `每 ${Math.max(1, Math.floor(rule.intervalDays))} 天`;
    case 'dayOfMonth':
      return `每月 ${Math.floor(rule.dayOfMonth)} 日`;
    case 'lastDayOfMonth':
      return '每月最后一天';
    case 'weekOfCycle': {
      const weeks = [...new Set(rule.activeWeeks)].sort((a, b) => a - b);
      const weeksLabel = weeks.length > 0 ? `第 ${weeks.join('、')} 周` : '未选周次';
      const base = `${rule.cycleWeeks} 周循环 · ${weeksLabel}`;
      if (rule.weekdays && rule.weekdays.length > 0 && rule.weekdays.length < 7) {
        return `${base} (${formatWeekdaysCompact(rule.weekdays)})`;
      }
      return base;
    }
  }
}

export function formatEffectiveRangeSummary(
  range?: EffectiveDateRange,
): string | null {
  if (!range || (!range.startGameDay && !range.endGameDay)) {
    return null;
  }
  if (range.startGameDay && range.endGameDay) {
    return `${range.startGameDay} ~ ${range.endGameDay}`;
  }
  if (range.startGameDay) {
    return `${range.startGameDay} 起`;
  }
  return `至 ${range.endGameDay}`;
}

function formatResetTimeOfDay(resetOffsetMinutes: number): string {
  const normalizedMinutes =
    ((resetOffsetMinutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const resetHour = pad2(Math.floor(normalizedMinutes / 60));
  const resetMin = pad2(normalizedMinutes % 60);
  return `${resetHour}:${resetMin}`;
}

function formatUtcDateParts(date: Date): { dateStr: string; timeStr: string } {
  const year = date.getUTCFullYear();
  const month = pad2(date.getUTCMonth() + 1);
  const day = pad2(date.getUTCDate());
  const hour = pad2(date.getUTCHours());
  const minute = pad2(date.getUTCMinutes());
  const second = pad2(date.getUTCSeconds());

  return {
    dateStr: `${year}-${month}-${day}`,
    timeStr: `${hour}:${minute}:${second}`,
  };
}

function formatZonedDateParts(
  date: Date,
  timeZone?: string,
): { dateStr: string; timeStr: string; hourMinuteStr: string } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const byType = new Map(parts.map((part) => [part.type, part.value]));

  const year = byType.get('year') ?? '0000';
  const month = byType.get('month') ?? '01';
  const day = byType.get('day') ?? '01';
  const hour = byType.get('hour') ?? '00';
  const minute = byType.get('minute') ?? '00';
  const second = byType.get('second') ?? '00';

  return {
    dateStr: `${year}-${month}-${day}`,
    timeStr: `${hour}:${minute}:${second}`,
    hourMinuteStr: `${hour}:${minute}`,
  };
}

function getLocalTimeZoneLabel(date: Date, timeZone?: string): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    });
    const tzPart = formatter
      .formatToParts(date)
      .find((part) => part.type === 'timeZoneName')?.value;
    if (tzPart) {
      return tzPart === 'GMT' ? 'UTC+0' : tzPart.replace(/^GMT/, 'UTC');
    }
  } catch {
    // Fallback below
  }

  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absMinutes = Math.abs(offsetMinutes);
  const hours = Math.floor(absMinutes / 60);
  const minutes = absMinutes % 60;
  return minutes === 0
    ? `UTC${sign}${hours}`
    : `UTC${sign}${hours}:${pad2(minutes)}`;
}

export function formatDurationHms(ms: number): string {
  const totalSeconds = Math.ceil(Math.max(0, ms) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
}

export function formatDurationCompact(ms: number): string {
  const totalMinutes = Math.ceil(Math.max(0, ms) / MINUTE_MS);
  if (totalMinutes < 60) {
    return `${totalMinutes}m`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours}h` : `${hours}h${pad2(minutes)}m`;
}

export function formatResetOffsetLabel(resetOffsetMinutes: number): string {
  if (resetOffsetMinutes === 0) {
    return '标准 00:00 (UTC-2)';
  }
  const sign = resetOffsetMinutes > 0 ? '+' : '-';
  const absMinutes = Math.abs(resetOffsetMinutes);
  const hours = Math.floor(absMinutes / 60);
  const minutes = absMinutes % 60;
  const delta = minutes === 0 ? `${sign}${hours}h` : `${sign}${hours}h${pad2(minutes)}m`;
  return `${formatResetTimeOfDay(resetOffsetMinutes)} (${delta})`;
}

const TIME_WINDOW_STATUS_LABELS: Record<TimeWindowStatus, string> = {
  upcoming: '未开始',
  active: '进行中',
  closing_soon: '即将截止',
  ended: '时段已过',
};

export function evaluateDailyTimeWindow(
  window: DailyTimeWindow,
  now: Date,
  options: TimeWindowEvaluationOptions,
): TimeWindowSnapshot | null {
  const startMinutes = parseTimeOfDayMinutes(window.startTime);
  const endMinutes = parseTimeOfDayMinutes(window.endTime);
  if (
    startMinutes === null ||
    endMinutes === null ||
    startMinutes >= endMinutes ||
    !isValidGameDay(options.gameDay)
  ) {
    return null;
  }

  const gameDayStartUtcMs =
    gameDayToUtcMs(options.gameDay) - SERVER_UTC_OFFSET_MINUTES * MINUTE_MS;
  const startUtcMs = gameDayStartUtcMs + startMinutes * MINUTE_MS;
  const endUtcMs = gameDayStartUtcMs + endMinutes * MINUTE_MS;
  const nowMs = now.getTime();

  const closingSoonMs =
    Math.max(1, options.closingSoonMinutes ?? TIME_WINDOW_CLOSING_SOON_MINUTES) *
    MINUTE_MS;

  let status: TimeWindowStatus;
  if (nowMs < startUtcMs) {
    status = 'upcoming';
  } else if (nowMs >= endUtcMs) {
    status = 'ended';
  } else if (endUtcMs - nowMs <= closingSoonMs) {
    status = 'closing_soon';
  } else {
    status = 'active';
  }

  const startAt = new Date(startUtcMs);
  const endAt = new Date(endUtcMs);
  const localStart = formatZonedDateParts(startAt, options.localTimeZone);
  const localEnd = formatZonedDateParts(endAt, options.localTimeZone);
  const crossesLocalDay = localEnd.dateStr !== localStart.dateStr;

  return {
    status,
    statusLabel: TIME_WINDOW_STATUS_LABELS[status],
    serverRangeLabel: `${window.startTime}–${window.endTime}`,
    localRangeLabel: crossesLocalDay
      ? `${localStart.hourMinuteStr}–${localEnd.hourMinuteStr}(+1天)`
      : `${localStart.hourMinuteStr}–${localEnd.hourMinuteStr}`,
    startAt,
    endAt,
    msUntilStart: Math.max(0, startUtcMs - nowMs),
    msUntilEnd: Math.max(0, endUtcMs - nowMs),
  };
}

export function getGameDaySnapshot(
  now: Date,
  options: GameDayOptions = {},
): GameDaySnapshot {
  const resetOffsetMinutes = options.resetOffsetMinutes ?? 0;
  const nowMs = now.getTime();

  const serverClockMs = nowMs + SERVER_UTC_OFFSET_MINUTES * MINUTE_MS;
  const serverParts = formatUtcDateParts(new Date(serverClockMs));

  const effectiveGameMs = serverClockMs - resetOffsetMinutes * MINUTE_MS;
  const effectiveParts = formatUtcDateParts(new Date(effectiveGameMs));

  const nextEffectiveDayStartMs = (Math.floor(effectiveGameMs / DAY_MS) + 1) * DAY_MS;
  const nextResetUtcMs =
    nextEffectiveDayStartMs +
    resetOffsetMinutes * MINUTE_MS -
    SERVER_UTC_OFFSET_MINUTES * MINUTE_MS;
  const nextResetAt = new Date(nextResetUtcMs);
  const msUntilNextReset = nextResetUtcMs - nowMs;

  const localParts = formatZonedDateParts(now, options.localTimeZone);
  const nextResetLocalParts = formatZonedDateParts(nextResetAt, options.localTimeZone);

  return {
    gameDay: effectiveParts.dateStr,
    resetOffsetMinutes,
    serverDateFormatted: serverParts.dateStr,
    serverTimeFormatted: serverParts.timeStr,
    localDateFormatted: localParts.dateStr,
    localTimeFormatted: localParts.timeStr,
    localTimeZoneLabel: getLocalTimeZoneLabel(now, options.localTimeZone),
    nextResetAt,
    nextResetServerTimeLabel: formatResetTimeOfDay(resetOffsetMinutes),
    nextResetLocalTimeLabel: nextResetLocalParts.hourMinuteStr,
    msUntilNextReset,
    countdownFormatted: formatDurationHms(msUntilNextReset),
  };
}

export function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || value.trim() === '') {
    return false;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed);
}

export function serverDateTimeToUtcIso(
  dateStr: GameDay,
  timeStr: string,
): string | null {
  const parts = parseGameDayParts(dateStr);
  const minutes = parseTimeOfDayMinutes(timeStr);
  if (!parts || minutes === null || minutes >= MINUTES_PER_DAY) {
    return null;
  }

  const serverMidnightUtcMs = Date.UTC(parts.year, parts.month - 1, parts.day);
  const serverInstantMs = serverMidnightUtcMs + minutes * MINUTE_MS;
  const actualUtcMs = serverInstantMs - SERVER_UTC_OFFSET_MINUTES * MINUTE_MS;
  return new Date(actualUtcMs).toISOString();
}

export function utcIsoToServerDateTime(
  iso: string,
): { date: GameDay; time: string } | null {
  if (!isValidIsoTimestamp(iso)) {
    return null;
  }
  const utcMs = Date.parse(iso);
  const serverMs = utcMs + SERVER_UTC_OFFSET_MINUTES * MINUTE_MS;
  const serverDate = new Date(serverMs);
  const date = `${serverDate.getUTCFullYear()}-${pad2(serverDate.getUTCMonth() + 1)}-${pad2(serverDate.getUTCDate())}`;
  const time = `${pad2(serverDate.getUTCHours())}:${pad2(serverDate.getUTCMinutes())}`;
  return { date, time };
}

export function formatDeadlineCountdown(msRemaining: number): string {
  if (msRemaining <= 0) {
    return '已过期';
  }
  const totalSeconds = Math.ceil(msRemaining / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const remAfterDays = totalSeconds % 86_400;
  const hours = Math.floor(remAfterDays / 3600);
  const minutes = Math.floor((remAfterDays % 3600) / 60);
  const seconds = remAfterDays % 60;
  const hms = `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
  return days > 0 ? `${days}天 ${hms}` : hms;
}

export function evaluateLimitedDeadline(
  deadlineAt: string,
  now: Date,
  options: LimitedDeadlineOptions = {},
): LimitedDeadlineSnapshot | null {
  if (!isValidIsoTimestamp(deadlineAt)) {
    return null;
  }
  const deadlineMs = Date.parse(deadlineAt);
  const deadlineDate = new Date(deadlineMs);
  const nowMs = now.getTime();
  const rawRemaining = deadlineMs - nowMs;
  const isExpired = rawRemaining <= 0;
  const msRemaining = Math.max(0, rawRemaining);

  let urgency: DeadlineUrgency;
  if (isExpired) {
    urgency = 'expired';
  } else if (msRemaining <= LIMITED_DEADLINE_CRITICAL_HOURS * HOUR_MS) {
    urgency = 'critical';
  } else if (msRemaining <= LIMITED_DEADLINE_SOON_HOURS * HOUR_MS) {
    urgency = 'soon';
  } else {
    urgency = 'normal';
  }

  const serverParts = utcIsoToServerDateTime(deadlineDate.toISOString());
  const localParts = formatZonedDateParts(deadlineDate, options.localTimeZone);

  return {
    isExpired,
    urgency,
    msRemaining,
    countdownLabel: formatDeadlineCountdown(rawRemaining),
    serverDeadlineLabel: serverParts ? `${serverParts.date} ${serverParts.time}` : '',
    localDeadlineLabel: `${localParts.dateStr} ${localParts.hourMinuteStr}`,
    deadlineDate,
  };
}
