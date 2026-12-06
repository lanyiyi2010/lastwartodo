import { describe, expect, it } from 'vitest';
import {
  computeAnchorGameDayForCycleDay,
  computeAnchorWeekForCurrentWeek,
  evaluateDailyTimeWindow,
  evaluateLimitedDeadline,
  formatRecurrenceSummary,
  getCycleWeekIndex,
  getEveryNDaysCycleDayIndex,
  getGameDaySnapshot,
  isRecurringTaskScheduledForGameDay,
  isWithinEffectiveRange,
  matchesRecurrenceRule,
  serverDateTimeToUtcIso,
  utcIsoToServerDateTime,
} from './schedule';
import type { RecurrenceRule } from './types';

describe('Schedule Engine — UTC-2 Game Day & Dual Clock', () => {
  it('stays on previous Game Day one second before 00:00 Server Time (UTC-2) and rolls over at 02:00 UTC', () => {
    const beforeReset = getGameDaySnapshot(new Date('2026-06-15T01:59:59.000Z'), {
      localTimeZone: 'Asia/Shanghai',
    });

    expect(beforeReset.gameDay).toBe('2026-06-14');
    expect(beforeReset.serverDateFormatted).toBe('2026-06-14');
    expect(beforeReset.serverTimeFormatted).toBe('23:59:59');
    expect(beforeReset.localDateFormatted).toBe('2026-06-15');
    expect(beforeReset.localTimeFormatted).toBe('09:59:59');
    expect(beforeReset.countdownFormatted).toBe('00:00:01');
    expect(beforeReset.nextResetServerTimeLabel).toBe('00:00');
    expect(beforeReset.nextResetLocalTimeLabel).toBe('10:00');

    const atReset = getGameDaySnapshot(new Date('2026-06-15T02:00:00.000Z'), {
      localTimeZone: 'Asia/Shanghai',
    });

    expect(atReset.gameDay).toBe('2026-06-15');
    expect(atReset.serverDateFormatted).toBe('2026-06-15');
    expect(atReset.serverTimeFormatted).toBe('00:00:00');
    expect(atReset.localDateFormatted).toBe('2026-06-15');
    expect(atReset.localTimeFormatted).toBe('10:00:00');
    expect(atReset.countdownFormatted).toBe('24:00:00');
    expect(atReset.nextResetAt.toISOString()).toBe('2026-06-16T02:00:00.000Z');
  });

  it('applies positive custom reset offset to shift the Game Day boundary later', () => {
    const stillPriorDay = getGameDaySnapshot(new Date('2026-06-15T02:30:00.000Z'), {
      resetOffsetMinutes: 60,
      localTimeZone: 'Asia/Shanghai',
    });

    expect(stillPriorDay.serverTimeFormatted).toBe('00:30:00');
    expect(stillPriorDay.gameDay).toBe('2026-06-14');
    expect(stillPriorDay.countdownFormatted).toBe('00:30:00');
    expect(stillPriorDay.nextResetServerTimeLabel).toBe('01:00');
    expect(stillPriorDay.nextResetLocalTimeLabel).toBe('11:00');

    const afterCustomReset = getGameDaySnapshot(new Date('2026-06-15T03:00:00.000Z'), {
      resetOffsetMinutes: 60,
      localTimeZone: 'Asia/Shanghai',
    });

    expect(afterCustomReset.gameDay).toBe('2026-06-15');
    expect(afterCustomReset.countdownFormatted).toBe('24:00:00');
  });

  it('applies negative custom reset offset to shift the Game Day boundary earlier', () => {
    const afterEarlyReset = getGameDaySnapshot(new Date('2026-06-15T01:30:00.000Z'), {
      resetOffsetMinutes: -60,
      localTimeZone: 'Asia/Shanghai',
    });

    expect(afterEarlyReset.serverTimeFormatted).toBe('23:30:00');
    expect(afterEarlyReset.gameDay).toBe('2026-06-15');
    expect(afterEarlyReset.countdownFormatted).toBe('23:30:00');
    expect(afterEarlyReset.nextResetServerTimeLabel).toBe('23:00');
    expect(afterEarlyReset.nextResetLocalTimeLabel).toBe('09:00');
  });

  it('handles leap-year February 29 Game Day rollover accurately', () => {
    const leapEve = getGameDaySnapshot(new Date('2028-02-29T01:59:59.000Z'), {
      localTimeZone: 'UTC',
    });
    const leapDay = getGameDaySnapshot(new Date('2028-02-29T02:00:00.000Z'), {
      localTimeZone: 'UTC',
    });
    const marchFirst = getGameDaySnapshot(new Date('2028-03-01T02:00:00.000Z'), {
      localTimeZone: 'UTC',
    });

    expect(leapEve.gameDay).toBe('2028-02-28');
    expect(leapDay.gameDay).toBe('2028-02-29');
    expect(marchFirst.gameDay).toBe('2028-03-01');
  });

  it('rounds sub-second remaining countdown up so it never displays 00:00:00 before rollover', () => {
    const halfSecondBefore = getGameDaySnapshot(new Date('2026-06-15T01:59:59.500Z'), {
      localTimeZone: 'UTC',
    });

    expect(halfSecondBefore.gameDay).toBe('2026-06-14');
    expect(halfSecondBefore.countdownFormatted).toBe('00:00:01');
  });
});

describe('Schedule Engine — All Six Game Day Recurrence Rules & Effective Ranges', () => {
  it('Rule 1 (daily): matches every valid Game Day', () => {
    const rule: RecurrenceRule = { type: 'daily' };
    expect(matchesRecurrenceRule(rule, '2026-06-15')).toBe(true);
    expect(matchesRecurrenceRule(rule, '2026-06-21')).toBe(true);
    expect(matchesRecurrenceRule(rule, '2028-02-29')).toBe(true);
    expect(formatRecurrenceSummary(rule)).toBe('每日');
  });

  it('Rule 2 (weekdays): evaluates VS Mon-Sat and Sunday-only Store schedules accurately', () => {
    const vsRule: RecurrenceRule = { type: 'weekdays', weekdays: [1, 2, 3, 4, 5, 6] };
    const sundayStoreRule: RecurrenceRule = { type: 'weekdays', weekdays: [0] };

    // 2026-06-15 is Monday .. 2026-06-21 is Sunday
    expect(matchesRecurrenceRule(vsRule, '2026-06-15')).toBe(true); // Mon
    expect(matchesRecurrenceRule(vsRule, '2026-06-20')).toBe(true); // Sat
    expect(matchesRecurrenceRule(vsRule, '2026-06-21')).toBe(false); // Sun

    expect(matchesRecurrenceRule(sundayStoreRule, '2026-06-20')).toBe(false); // Sat
    expect(matchesRecurrenceRule(sundayStoreRule, '2026-06-21')).toBe(true); // Sun

    expect(formatRecurrenceSummary(vsRule)).toBe('每周 · 周一至周六');
    expect(formatRecurrenceSummary(sundayStoreRule)).toBe('每周 · 周日');
  });

  it('Rule 3 (everyNDays): aligns Marshall Guard every-2-days and arbitrary N-day anchors forward and backward', () => {
    const marshallRule: RecurrenceRule = {
      type: 'everyNDays',
      intervalDays: 2,
      anchorGameDay: '2026-06-15',
    };

    expect(matchesRecurrenceRule(marshallRule, '2026-06-13')).toBe(true); // -2d
    expect(matchesRecurrenceRule(marshallRule, '2026-06-14')).toBe(false); // -1d
    expect(matchesRecurrenceRule(marshallRule, '2026-06-15')).toBe(true); // 0d
    expect(matchesRecurrenceRule(marshallRule, '2026-06-16')).toBe(false); // +1d
    expect(matchesRecurrenceRule(marshallRule, '2026-06-17')).toBe(true); // +2d
    expect(matchesRecurrenceRule(marshallRule, '2026-06-18')).toBe(false); // +3d
    expect(matchesRecurrenceRule(marshallRule, '2026-06-19')).toBe(true); // +4d

    // Every 3 days crossing month boundary (June has 30 days)
    const everyThreeDays: RecurrenceRule = {
      type: 'everyNDays',
      intervalDays: 3,
      anchorGameDay: '2026-06-29',
    };
    expect(matchesRecurrenceRule(everyThreeDays, '2026-06-29')).toBe(true);
    expect(matchesRecurrenceRule(everyThreeDays, '2026-06-30')).toBe(false);
    expect(matchesRecurrenceRule(everyThreeDays, '2026-07-01')).toBe(false);
    expect(matchesRecurrenceRule(everyThreeDays, '2026-07-02')).toBe(true);
  });

  it('Rule 4 (dayOfMonth): triggers strictly on the specified day of the month', () => {
    const midMonth: RecurrenceRule = { type: 'dayOfMonth', dayOfMonth: 15 };
    const thirtyFirst: RecurrenceRule = { type: 'dayOfMonth', dayOfMonth: 31 };

    expect(matchesRecurrenceRule(midMonth, '2026-06-14')).toBe(false);
    expect(matchesRecurrenceRule(midMonth, '2026-06-15')).toBe(true);
    expect(matchesRecurrenceRule(midMonth, '2026-06-16')).toBe(false);

    expect(matchesRecurrenceRule(thirtyFirst, '2026-06-30')).toBe(false);
    expect(matchesRecurrenceRule(thirtyFirst, '2026-07-31')).toBe(true);
    expect(matchesRecurrenceRule(thirtyFirst, '2026-02-28')).toBe(false);
  });

  it('Rule 5 (lastDayOfMonth): handles 28, leap-year 29, 30, and 31 automatically (Honor Store)', () => {
    const honorStoreRule: RecurrenceRule = { type: 'lastDayOfMonth' };

    // Non-leap year February (2026)
    expect(matchesRecurrenceRule(honorStoreRule, '2026-02-27')).toBe(false);
    expect(matchesRecurrenceRule(honorStoreRule, '2026-02-28')).toBe(true);

    // Leap year February (2028)
    expect(matchesRecurrenceRule(honorStoreRule, '2028-02-28')).toBe(false);
    expect(matchesRecurrenceRule(honorStoreRule, '2028-02-29')).toBe(true);

    // Century rules: 2100 is NOT a leap year; 2000 IS a leap year
    expect(matchesRecurrenceRule(honorStoreRule, '2100-02-28')).toBe(true);
    expect(matchesRecurrenceRule(honorStoreRule, '2000-02-28')).toBe(false);
    expect(matchesRecurrenceRule(honorStoreRule, '2000-02-29')).toBe(true);

    // 30-day & 31-day months
    expect(matchesRecurrenceRule(honorStoreRule, '2026-04-29')).toBe(false);
    expect(matchesRecurrenceRule(honorStoreRule, '2026-04-30')).toBe(true);
    expect(matchesRecurrenceRule(honorStoreRule, '2026-01-30')).toBe(false);
    expect(matchesRecurrenceRule(honorStoreRule, '2026-01-31')).toBe(true);
    expect(matchesRecurrenceRule(honorStoreRule, '2026-12-31')).toBe(true);
  });

  it('Rule 6 (weekOfCycle): tracks 3-week Storm Arena / 3v3 Brawl boundaries and bi-weekly weekday combos accurately', () => {
    const anchor = '2026-06-01'; // Monday (Week 1)
    const stormArena: RecurrenceRule = {
      type: 'weekOfCycle',
      cycleWeeks: 3,
      activeWeeks: [1],
    };
    const brawl3v3: RecurrenceRule = {
      type: 'weekOfCycle',
      cycleWeeks: 3,
      activeWeeks: [2, 3],
    };

    // Week 1: Mon 2026-06-01 .. Sun 2026-06-07
    expect(matchesRecurrenceRule(stormArena, '2026-06-01', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(stormArena, '2026-06-07', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(brawl3v3, '2026-06-07', { cycleAnchorWeekStart: anchor })).toBe(false);

    // Week 2 boundary: Mon 2026-06-08 .. Sun 2026-06-14
    expect(matchesRecurrenceRule(stormArena, '2026-06-08', { cycleAnchorWeekStart: anchor })).toBe(false);
    expect(matchesRecurrenceRule(brawl3v3, '2026-06-08', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(brawl3v3, '2026-06-14', { cycleAnchorWeekStart: anchor })).toBe(true);

    // Week 3: Mon 2026-06-15 .. Sun 2026-06-21
    expect(matchesRecurrenceRule(stormArena, '2026-06-15', { cycleAnchorWeekStart: anchor })).toBe(false);
    expect(matchesRecurrenceRule(brawl3v3, '2026-06-15', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(brawl3v3, '2026-06-21', { cycleAnchorWeekStart: anchor })).toBe(true);

    // Week 4 wraps cleanly back to Week 1: Mon 2026-06-22
    expect(matchesRecurrenceRule(stormArena, '2026-06-22', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(brawl3v3, '2026-06-22', { cycleAnchorWeekStart: anchor })).toBe(false);

    // Mid-week anchor date (Wednesday 2026-06-03) normalizes to Monday 2026-06-01
    expect(getCycleWeekIndex('2026-06-01', 3, '2026-06-03')).toBe(1);
    expect(getCycleWeekIndex('2026-06-08', 3, '2026-06-03')).toBe(2);

    // Calibration helper computes exact anchor Monday for "current week is Week K"
    const calibratedForWeek2 = computeAnchorWeekForCurrentWeek('2026-06-17', 2, 3); // Wed in 2026-06-15 week
    expect(calibratedForWeek2).toBe('2026-06-08');
    expect(getCycleWeekIndex('2026-06-17', 3, calibratedForWeek2)).toBe(2);
    expect(getCycleWeekIndex('2026-06-22', 3, calibratedForWeek2)).toBe(3);

    // Bi-weekly Wed-Fri Zombie Invasion (Week 1) vs General's Trial (Week 2)
    const zombieInvasion: RecurrenceRule = {
      type: 'weekOfCycle',
      cycleWeeks: 2,
      activeWeeks: [1],
      weekdays: [3, 4, 5],
    };
    const generalsTrial: RecurrenceRule = {
      type: 'weekOfCycle',
      cycleWeeks: 2,
      activeWeeks: [2],
      weekdays: [3, 4, 5],
    };
    // Week 1: Tue 2026-06-02 (no), Wed 2026-06-03 (yes), Fri 2026-06-05 (yes), Sat 2026-06-06 (no)
    expect(matchesRecurrenceRule(zombieInvasion, '2026-06-02', { cycleAnchorWeekStart: anchor })).toBe(false);
    expect(matchesRecurrenceRule(zombieInvasion, '2026-06-03', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(zombieInvasion, '2026-06-05', { cycleAnchorWeekStart: anchor })).toBe(true);
    expect(matchesRecurrenceRule(zombieInvasion, '2026-06-06', { cycleAnchorWeekStart: anchor })).toBe(false);
    expect(matchesRecurrenceRule(generalsTrial, '2026-06-03', { cycleAnchorWeekStart: anchor })).toBe(false);

    // Week 2: Wed 2026-06-10 -> General's Trial active, Zombie Invasion inactive
    expect(matchesRecurrenceRule(zombieInvasion, '2026-06-10', { cycleAnchorWeekStart: anchor })).toBe(false);
    expect(matchesRecurrenceRule(generalsTrial, '2026-06-10', { cycleAnchorWeekStart: anchor })).toBe(true);

    // Per-task independent anchorWeekStart overrides global cycleAnchorWeekStart
    const independentStorm: RecurrenceRule = {
      type: 'weekOfCycle',
      cycleWeeks: 3,
      activeWeeks: [1],
      anchorWeekStart: computeAnchorWeekForCurrentWeek('2026-06-15', 1, 3), // 2026-06-15 -> Week 1 on 2026-06-15
    };
    // Global anchor (2026-06-01) puts 2026-06-15 in Week 3, so global Storm Arena is false,
    // while independent Storm Arena is in Week 1 -> true!
    expect(matchesRecurrenceRule(stormArena, '2026-06-15', { cycleAnchorWeekStart: anchor })).toBe(false);
    expect(matchesRecurrenceRule(independentStorm, '2026-06-15', { cycleAnchorWeekStart: anchor })).toBe(true);
  });

  it('computes 1-indexed everyNDays cycle day positions and anchor Game Days symmetrically', () => {
    // 3-day cycle on 2026-06-15
    const day1Anchor = computeAnchorGameDayForCycleDay('2026-06-15', 1, 3);
    expect(day1Anchor).toBe('2026-06-15');
    expect(getEveryNDaysCycleDayIndex('2026-06-15', 3, day1Anchor)).toBe(1);
    expect(getEveryNDaysCycleDayIndex('2026-06-16', 3, day1Anchor)).toBe(2);
    expect(getEveryNDaysCycleDayIndex('2026-06-17', 3, day1Anchor)).toBe(3);
    expect(getEveryNDaysCycleDayIndex('2026-06-18', 3, day1Anchor)).toBe(1);

    const day2Anchor = computeAnchorGameDayForCycleDay('2026-06-15', 2, 3);
    expect(day2Anchor).toBe('2026-06-14');
    expect(getEveryNDaysCycleDayIndex('2026-06-15', 3, day2Anchor)).toBe(2);
    expect(
      matchesRecurrenceRule(
        { type: 'everyNDays', intervalDays: 3, anchorGameDay: day2Anchor },
        '2026-06-15',
      ),
    ).toBe(false);
    expect(
      matchesRecurrenceRule(
        { type: 'everyNDays', intervalDays: 3, anchorGameDay: day2Anchor },
        '2026-06-17',
      ),
    ).toBe(true);

    // Future anchor (tomorrow triggers) -> today is Day 3 of 3
    expect(getEveryNDaysCycleDayIndex('2026-06-15', 3, '2026-06-16')).toBe(3);

    // Clamps out-of-range targetDayIndex safely
    expect(computeAnchorGameDayForCycleDay('2026-06-15', 99, 3)).toBe('2026-06-13');
    expect(computeAnchorGameDayForCycleDay('2026-06-15', 0, 3)).toBe('2026-06-15');
  });

  it('enforces optional effective start/end Game Day date ranges inclusively', () => {
    const range = { startGameDay: '2026-06-10', endGameDay: '2026-06-20' };
    expect(isWithinEffectiveRange('2026-06-09', range)).toBe(false);
    expect(isWithinEffectiveRange('2026-06-10', range)).toBe(true);
    expect(isWithinEffectiveRange('2026-06-15', range)).toBe(true);
    expect(isWithinEffectiveRange('2026-06-20', range)).toBe(true);
    expect(isWithinEffectiveRange('2026-06-21', range)).toBe(false);

    expect(
      isRecurringTaskScheduledForGameDay(
        {
          recurrence: { type: 'daily' },
          effectiveRange: { startGameDay: '2026-06-15' },
        },
        '2026-06-14',
      ),
    ).toBe(false);
    expect(
      isRecurringTaskScheduledForGameDay(
        {
          recurrence: { type: 'daily' },
          effectiveRange: { startGameDay: '2026-06-15' },
        },
        '2026-06-15',
      ),
    ).toBe(true);
  });
});

describe('Schedule Engine — Daily Time Windows & Live Status Classification', () => {
  it('classifies upcoming, active, closing_soon, and ended states with dual Server & Local Time labels', () => {
    // Game Day 2026-06-15, Server Window 12:00–14:00 (UTC-2 => 14:00–16:00 UTC => 22:00–00:00(+1天) Asia/Shanghai)
    const window = { startTime: '12:00', endTime: '14:00' };
    const options = { gameDay: '2026-06-15', localTimeZone: 'Asia/Shanghai' };

    // 11:00 Server Time (13:00Z) -> upcoming
    const upcoming = evaluateDailyTimeWindow(
      window,
      new Date('2026-06-15T13:00:00.000Z'),
      options,
    );
    expect(upcoming?.status).toBe('upcoming');
    expect(upcoming?.statusLabel).toBe('未开始');
    expect(upcoming?.serverRangeLabel).toBe('12:00–14:00');
    expect(upcoming?.localRangeLabel).toBe('22:00–00:00(+1天)');
    expect(upcoming?.msUntilStart).toBe(3_600_000);

    // 12:00 Server Time (14:00Z) -> active (2h remaining > 30m)
    const active = evaluateDailyTimeWindow(
      window,
      new Date('2026-06-15T14:00:00.000Z'),
      options,
    );
    expect(active?.status).toBe('active');
    expect(active?.statusLabel).toBe('进行中');

    // 13:29:59 Server Time (15:29:59Z) -> still active (30m 01s remaining)
    const stillActive = evaluateDailyTimeWindow(
      window,
      new Date('2026-06-15T15:29:59.000Z'),
      options,
    );
    expect(stillActive?.status).toBe('active');

    // 13:30:00 Server Time (15:30:00Z) -> closing_soon (exact 30m remaining)
    const closingSoon = evaluateDailyTimeWindow(
      window,
      new Date('2026-06-15T15:30:00.000Z'),
      options,
    );
    expect(closingSoon?.status).toBe('closing_soon');
    expect(closingSoon?.statusLabel).toBe('即将截止');
    expect(closingSoon?.msUntilEnd).toBe(1_800_000);

    // 14:00:00 Server Time (16:00:00Z) -> ended
    const ended = evaluateDailyTimeWindow(
      window,
      new Date('2026-06-15T16:00:00.000Z'),
      options,
    );
    expect(ended?.status).toBe('ended');
    expect(ended?.statusLabel).toBe('时段已过');
    expect(ended?.msUntilEnd).toBe(0);
  });

  it('formats same-day local windows cleanly without +1 day suffix and rejects inverted windows', () => {
    const sameDay = evaluateDailyTimeWindow(
      { startTime: '08:00', endTime: '10:00' },
      new Date('2026-06-15T11:00:00.000Z'),
      { gameDay: '2026-06-15', localTimeZone: 'Asia/Shanghai' },
    );
    expect(sameDay?.serverRangeLabel).toBe('08:00–10:00');
    expect(sameDay?.localRangeLabel).toBe('18:00–20:00');
    expect(sameDay?.status).toBe('active');

    const invalid = evaluateDailyTimeWindow(
      { startTime: '14:00', endTime: '12:00' },
      new Date('2026-06-15T11:00:00.000Z'),
      { gameDay: '2026-06-15', localTimeZone: 'UTC' },
    );
    expect(invalid).toBeNull();
  });
});

describe('Schedule Engine — Limited-Time Event Deadlines & Urgency Countdown', () => {
  it('converts Server Time (UTC-2) date+time to UTC ISO and back losslessly', () => {
    // 2026-06-15 23:59 Server Time (UTC-2) == 2026-06-16T01:59:00.000Z
    const iso = serverDateTimeToUtcIso('2026-06-15', '23:59');
    expect(iso).toBe('2026-06-16T01:59:00.000Z');
    expect(utcIsoToServerDateTime(iso!)).toEqual({
      date: '2026-06-15',
      time: '23:59',
    });

    // 2026-06-16 00:00 Server Time (UTC-2) == 2026-06-16T02:00:00.000Z
    expect(serverDateTimeToUtcIso('2026-06-16', '00:00')).toBe(
      '2026-06-16T02:00:00.000Z',
    );
    expect(utcIsoToServerDateTime('2026-06-16T02:00:00.000Z')).toEqual({
      date: '2026-06-16',
      time: '00:00',
    });

    // Invalid inputs return null
    expect(serverDateTimeToUtcIso('2026-02-30', '12:00')).toBeNull();
    expect(serverDateTimeToUtcIso('2026-06-15', '25:00')).toBeNull();
    expect(utcIsoToServerDateTime('not-a-date')).toBeNull();
  });

  it('classifies normal, soon, critical, and expired urgency tiers with dual Server & Local deadline labels', () => {
    // Deadline: 2026-06-17T14:00:00.000Z => Server (UTC-2) 2026-06-17 12:00 / Local (Asia/Shanghai UTC+8) 2026-06-17 22:00
    const deadlineAt = '2026-06-17T14:00:00.000Z';
    const opts = { localTimeZone: 'Asia/Shanghai' };

    // 2 days 3h 15m 30s remaining -> normal
    const normal = evaluateLimitedDeadline(
      deadlineAt,
      new Date('2026-06-15T10:44:30.000Z'),
      opts,
    );
    expect(normal).not.toBeNull();
    expect(normal?.isExpired).toBe(false);
    expect(normal?.urgency).toBe('normal');
    expect(normal?.countdownLabel).toBe('2天 03:15:30');
    expect(normal?.serverDeadlineLabel).toBe('2026-06-17 12:00');
    expect(normal?.localDeadlineLabel).toBe('2026-06-17 22:00');

    // Exactly 24h remaining -> soon
    const soon = evaluateLimitedDeadline(
      deadlineAt,
      new Date('2026-06-16T14:00:00.000Z'),
      opts,
    );
    expect(soon?.isExpired).toBe(false);
    expect(soon?.urgency).toBe('soon');
    expect(soon?.countdownLabel).toBe('1天 00:00:00');

    // 5h 59m 59s remaining (<= 6h) -> critical
    const critical = evaluateLimitedDeadline(
      deadlineAt,
      new Date('2026-06-17T08:00:01.000Z'),
      opts,
    );
    expect(critical?.isExpired).toBe(false);
    expect(critical?.urgency).toBe('critical');
    expect(critical?.countdownLabel).toBe('05:59:59');

    // Half-second before deadline -> still not expired, rounds up to 00:00:01
    const almostExpired = evaluateLimitedDeadline(
      deadlineAt,
      new Date('2026-06-17T13:59:59.500Z'),
      opts,
    );
    expect(almostExpired?.isExpired).toBe(false);
    expect(almostExpired?.urgency).toBe('critical');
    expect(almostExpired?.countdownLabel).toBe('00:00:01');

    // Exactly at deadline -> expired
    const atDeadline = evaluateLimitedDeadline(
      deadlineAt,
      new Date('2026-06-17T14:00:00.000Z'),
      opts,
    );
    expect(atDeadline?.isExpired).toBe(true);
    expect(atDeadline?.urgency).toBe('expired');
    expect(atDeadline?.msRemaining).toBe(0);
    expect(atDeadline?.countdownLabel).toBe('已过期');

    // Invalid deadline returns null
    expect(evaluateLimitedDeadline('invalid-iso', new Date('2026-06-15T10:00:00.000Z'))).toBeNull();
  });
});
