import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../test/environment';
import {
  buildServerExchangeRequestPayload,
  collectAllScopedServerIds,
  evaluateServerSnapshot,
  evaluateWatchedServersRadar,
  expandWatchedServers,
  getArmsRaceSchedule,
  getBiWeeklyEventSchedule,
  getServerGameDay,
  getVsDailyTheme,
  parseRawServerExchangeDocument,
  parseServerExchangePayload,
  parseWatchedServerExpression,
  SERVER_EXCHANGE_SCHEMA_VERSION,
} from './serverIntelligence';
import {
  addWatchedServers,
  applyScopedServerSync,
  clearServerManualCalibration,
  createInitialState,
  createProfile,
  flipBiWeeklyEventSchedule,
  getActiveProfile,
  loadState,
  removeWatchedServer,
  saveState,
  setServerManualCalibration,
  STORAGE_KEY,
  updateProfile,
} from './store';
import type { ScopedServerRecord, WatchedServerSpec } from './types';

describe('Server Intelligence — Server Day, Season & 3-Day Shiny Task Rotation', () => {
  it('computes Server Day and 3-day Shiny Task cycle anchored at UTC-2 (00:00 Server Time)', () => {
    const server105: ScopedServerRecord = {
      serverId: 105,
      createdAt: '2026-06-01T02:00:00.000Z', // 2026-06-01 00:00 Server Time (UTC-2)
      source: 'cpt-hedge',
      updatedAt: '2026-06-01T02:00:00.000Z',
    };

    // 2026-06-02T01:59:59Z is still 2026-06-01 23:59:59 UTC-2 -> Server Day 1 (Shiny Today)
    const beforeRollover = evaluateServerSnapshot(
      105,
      server105,
      new Date('2026-06-02T01:59:59.000Z'),
    );
    expect(getServerGameDay(new Date('2026-06-02T01:59:59.000Z'))).toBe('2026-06-01');
    expect(beforeRollover.serverDay).toBe(1);
    expect(beforeRollover.shiny.status).toBe('today');
    expect(beforeRollover.shiny.daysUntilShiny).toBe(0);
    expect(beforeRollover.shiny.isToday).toBe(true);

    // 2026-06-02T02:00:00Z crosses into 2026-06-02 00:00:00 UTC-2 -> Server Day 2 (next Shiny is Day 4 -> In 2 days)
    const day2 = evaluateServerSnapshot(
      105,
      server105,
      new Date('2026-06-02T02:00:00.000Z'),
    );
    expect(day2.serverDay).toBe(2);
    expect(day2.shiny.status).toBe('in_2_days');
    expect(day2.shiny.daysUntilShiny).toBe(2);
    expect(day2.shiny.isToday).toBe(false);

    // Server Day 3 (2026-06-03) -> next Shiny is Day 4 -> Tomorrow
    const day3 = evaluateServerSnapshot(
      105,
      server105,
      new Date('2026-06-03T10:00:00.000Z'),
    );
    expect(day3.serverDay).toBe(3);
    expect(day3.shiny.status).toBe('tomorrow');
    expect(day3.shiny.daysUntilShiny).toBe(1);
    expect(day3.shiny.isToday).toBe(false);

    // Server Day 4 (2026-06-04) -> (4 - 1) % 3 === 0 -> Shiny Today
    const day4 = evaluateServerSnapshot(
      105,
      server105,
      new Date('2026-06-04T02:00:00.000Z'),
    );
    expect(day4.serverDay).toBe(4);
    expect(day4.shiny.status).toBe('today');
    expect(day4.shiny.daysUntilShiny).toBe(0);
    expect(day4.shiny.isToday).toBe(true);
  });

  it('derives current Season from explicit season timestamps first and falls back to Server Day estimate', () => {
    const withSeasons: ScopedServerRecord = {
      serverId: 105,
      createdAt: '2025-10-01T02:00:00.000Z',
      seasonStarts: [
        { season: 1, startAt: '2026-02-01T02:00:00.000Z' },
        { season: 2, startAt: '2026-05-15T02:00:00.000Z' },
        { season: 3, startAt: '2026-09-01T02:00:00.000Z' },
      ],
      source: 'cpt-hedge',
      updatedAt: '2026-06-01T00:00:00.000Z',
    };

    const s2Snap = evaluateServerSnapshot(
      105,
      withSeasons,
      new Date('2026-06-15T05:00:00.000Z'),
    );
    expect(s2Snap.season?.seasonNumber).toBe(2);
    expect(s2Snap.season?.shortLabel).toBe('S2');
    expect(s2Snap.season?.isEstimated).toBe(false);

    // Fallback when seasonStarts is absent: Server Day 150 -> S1 (estimated), Day 40 -> Pre-Season S0
    const withoutSeasons: ScopedServerRecord = {
      serverId: 204,
      createdAt: '2026-01-17T02:00:00.000Z', // 150 days inclusive to 2026-06-15 (diff 149 + 1 = 150)
      source: 'cpt-hedge',
      updatedAt: '2026-06-01T00:00:00.000Z',
    };
    const estS1 = evaluateServerSnapshot(
      204,
      withoutSeasons,
      new Date('2026-06-15T05:00:00.000Z'),
    );
    expect(estS1.serverDay).toBe(150);
    expect(estS1.season?.seasonNumber).toBe(1);
    expect(estS1.season?.shortLabel).toBe('S1');
    expect(estS1.season?.isEstimated).toBe(true);

    const youngServer: ScopedServerRecord = {
      serverId: 999,
      createdAt: '2026-05-15T02:00:00.000Z',
      source: 'cpt-hedge',
      updatedAt: '2026-06-01T00:00:00.000Z',
    };
    const preSeason = evaluateServerSnapshot(
      999,
      youngServer,
      new Date('2026-06-15T05:00:00.000Z'),
    );
    expect(preSeason.season?.seasonNumber).toBe(0);
    expect(preSeason.season?.shortLabel).toBe('S0');
    expect(preSeason.season?.isEstimated).toBe(true);
  });

  it('gives manual calibration (createdGameDay or shinyOffset) strict precedence over scraped timestamps', () => {
    // Scraped createdAt 2026-06-01 -> on 2026-06-02 it would be Day 2 (In 2 days)
    const manualDateRecord: ScopedServerRecord = {
      serverId: 105,
      createdAt: '2026-06-01T02:00:00.000Z',
      source: 'cpt-hedge',
      manualCalibration: {
        mode: 'createdGameDay',
        createdGameDay: '2026-05-30', // On 2026-06-02 -> Day 4 -> Shiny Today!
        updatedAt: '2026-06-02T03:00:00.000Z',
      },
      updatedAt: '2026-06-02T03:00:00.000Z',
    };

    const overriddenByDate = evaluateServerSnapshot(
      105,
      manualDateRecord,
      new Date('2026-06-02T05:00:00.000Z'),
    );
    expect(overriddenByDate.serverDay).toBe(4);
    expect(overriddenByDate.shiny.status).toBe('today');
    expect(overriddenByDate.isManuallyCalibrated).toBe(true);

    // Manual shinyOffset: user marks "Tomorrow" on 2026-06-02
    const manualOffsetRecord: ScopedServerRecord = {
      serverId: 105,
      createdAt: '2026-06-01T02:00:00.000Z',
      source: 'cpt-hedge',
      manualCalibration: {
        mode: 'shinyOffset',
        anchorGameDay: '2026-06-02',
        offsetDays: 1, // Tomorrow -> 2026-06-03 is Shiny
        updatedAt: '2026-06-02T03:00:00.000Z',
      },
      updatedAt: '2026-06-02T03:00:00.000Z',
    };

    const onJune2 = evaluateServerSnapshot(
      105,
      manualOffsetRecord,
      new Date('2026-06-02T05:00:00.000Z'),
    );
    expect(onJune2.shiny.status).toBe('tomorrow');
    expect(onJune2.shiny.daysUntilShiny).toBe(1);
    expect(onJune2.isManuallyCalibrated).toBe(true);

    const onJune3 = evaluateServerSnapshot(
      105,
      manualOffsetRecord,
      new Date('2026-06-03T05:00:00.000Z'),
    );
    expect(onJune3.shiny.status).toBe('today');
    expect(onJune3.shiny.daysUntilShiny).toBe(0);

    const onJune4 = evaluateServerSnapshot(
      105,
      manualOffsetRecord,
      new Date('2026-06-04T05:00:00.000Z'),
    );
    expect(onJune4.shiny.status).toBe('in_2_days');
    expect(onJune4.shiny.daysUntilShiny).toBe(2);
  });
});

describe('Server Intelligence — Bi-Weekly Events, VS Themes & 4-Hour Arms Race', () => {
  it('alternates This Week and Next Week between Zombie Invasion + Rampage Bosses and General\'s Trial + Doomsday', () => {
    const anchor = '2026-06-15'; // Monday

    // Week 0 (Mon 2026-06-15 .. Sun 2026-06-21)
    const week0Mon = getBiWeeklyEventSchedule('2026-06-15', anchor);
    expect(week0Mon.thisWeek.cycle).toBe('zombie');
    expect(week0Mon.thisWeek.midweekEvent.nameEn).toBe('Zombie Invasion');
    expect(week0Mon.thisWeek.sundayEvent.nameEn).toBe('Rampage Bosses');
    expect(week0Mon.thisWeek.isMidweekActive).toBe(false);
    expect(week0Mon.thisWeek.isSundayActive).toBe(false);

    expect(week0Mon.nextWeek.cycle).toBe('general');
    expect(week0Mon.nextWeek.midweekEvent.nameEn).toBe("General's Trial");
    expect(week0Mon.nextWeek.sundayEvent.nameEn).toBe('Doomsday');

    // Wednesday & Sunday active flags within Week 0
    const week0Wed = getBiWeeklyEventSchedule('2026-06-17', anchor);
    expect(week0Wed.thisWeek.isMidweekActive).toBe(true);
    expect(week0Wed.thisWeek.isSundayActive).toBe(false);

    const week0Sun = getBiWeeklyEventSchedule('2026-06-21', anchor);
    expect(week0Sun.thisWeek.isMidweekActive).toBe(false);
    expect(week0Sun.thisWeek.isSundayActive).toBe(true);

    // Week 1 (Mon 2026-06-22 .. Sun 2026-06-28) flips cleanly
    const week1Mon = getBiWeeklyEventSchedule('2026-06-22', anchor);
    expect(week1Mon.thisWeek.cycle).toBe('general');
    expect(week1Mon.thisWeek.midweekEvent.nameEn).toBe("General's Trial");
    expect(week1Mon.thisWeek.sundayEvent.nameEn).toBe('Doomsday');
    expect(week1Mon.nextWeek.cycle).toBe('zombie');
    expect(week1Mon.nextWeek.midweekEvent.nameEn).toBe('Zombie Invasion');
    expect(week1Mon.nextWeek.sundayEvent.nameEn).toBe('Rampage Bosses');
    expect(week1Mon.isManuallyCalibrated).toBe(false);
    expect(week1Mon.isFlipped).toBe(false);
  });

  it('supports manual bi-weekly calibration across current, next, and +2 weeks', () => {
    const anchor = '2026-06-15'; // Monday -> default zombie

    const sameWeek = getBiWeeklyEventSchedule('2026-06-17', anchor, {
      calibration: {
        anchorWeekStart: '2026-06-15',
        cycle: 'general',
        updatedAt: '2026-06-17T05:00:00.000Z',
      },
    });
    expect(sameWeek.isManuallyCalibrated).toBe(true);
    expect(sameWeek.isFlipped).toBe(true);
    expect(sameWeek.thisWeek.cycle).toBe('general');
    expect(sameWeek.thisWeek.midweekEvent.nameEn).toBe("General's Trial");
    expect(sameWeek.nextWeek.cycle).toBe('zombie');

    const nextWeek = getBiWeeklyEventSchedule('2026-06-24', anchor, {
      calibration: {
        anchorWeekStart: '2026-06-15',
        cycle: 'general',
        updatedAt: '2026-06-17T05:00:00.000Z',
      },
    });
    expect(nextWeek.isManuallyCalibrated).toBe(true);
    expect(nextWeek.isFlipped).toBe(true);
    expect(nextWeek.thisWeek.cycle).toBe('zombie');
    expect(nextWeek.nextWeek.cycle).toBe('general');

    const plusTwoWeeks = getBiWeeklyEventSchedule('2026-06-29', anchor, {
      calibration: {
        anchorWeekStart: '2026-06-15',
        cycle: 'general',
        updatedAt: '2026-06-17T05:00:00.000Z',
      },
    });
    expect(plusTwoWeeks.thisWeek.cycle).toBe('general');
    expect(plusTwoWeeks.isFlipped).toBe(true);

    // Explicitly confirming the default parity sets isManuallyCalibrated=true but isFlipped=false
    const unflipped = getBiWeeklyEventSchedule('2026-06-15', anchor, {
      calibration: {
        anchorWeekStart: '2026-06-15',
        cycle: 'zombie',
        updatedAt: '2026-06-17T05:00:00.000Z',
      },
    });
    expect(unflipped.isManuallyCalibrated).toBe(true);
    expect(unflipped.isFlipped).toBe(false);
    expect(unflipped.thisWeek.cycle).toBe('zombie');
  });

  it('computes Today\'s VS Alliance Duel theme for Mon–Sat and Sunday Prep', () => {
    expect(getVsDailyTheme('2026-06-15')).toMatchObject({
      dayNumber: 1,
      nameEn: 'Radar Training',
      isPrepDay: false,
    });
    expect(getVsDailyTheme('2026-06-16')).toMatchObject({
      dayNumber: 2,
      nameEn: 'Base Expansion',
      isPrepDay: false,
    });
    expect(getVsDailyTheme('2026-06-17')).toMatchObject({
      dayNumber: 3,
      nameEn: 'Age of Science',
      isPrepDay: false,
    });
    expect(getVsDailyTheme('2026-06-18')).toMatchObject({
      dayNumber: 4,
      nameEn: 'Train Heroes',
      isPrepDay: false,
    });
    expect(getVsDailyTheme('2026-06-19')).toMatchObject({
      dayNumber: 5,
      nameEn: 'Total Mobilization',
      isPrepDay: false,
    });
    expect(getVsDailyTheme('2026-06-20')).toMatchObject({
      dayNumber: 6,
      nameEn: 'Enemy Buster',
      isPrepDay: false,
    });
    expect(getVsDailyTheme('2026-06-21')).toMatchObject({
      dayNumber: null,
      nameEn: 'VS Prep',
      isPrepDay: true,
    });
  });

  it('computes current and next 4-hour Arms Race slots in both Server Time (UTC-2) and Local Time, including midnight rollover', () => {
    // 2026-06-15T05:30:00Z => UTC-2 is 2026-06-15 03:30:00 (Slot 0: 00:00–04:00)
    // In Asia/Shanghai (UTC+8, +10h vs UTC-2): 00:00–04:00 Server = 10:00–14:00 Local
    const slot0 = getArmsRaceSchedule(new Date('2026-06-15T05:30:00.000Z'), {
      localTimeZone: 'Asia/Shanghai',
    });
    expect(slot0.current.slotIndex).toBe(0);
    expect(slot0.current.serverRangeLabel).toBe('00:00–04:00');
    expect(slot0.current.localRangeLabel).toBe('10:00–14:00');
    expect(slot0.current.msRemaining).toBe(30 * 60_000);
    expect(slot0.current.remainingFormatted).toBe('00:30:00');

    expect(slot0.next.slotIndex).toBe(1);
    expect(slot0.next.gameDay).toBe('2026-06-15');
    expect(slot0.next.serverRangeLabel).toBe('04:00–08:00');
    expect(slot0.next.localRangeLabel).toBe('14:00–18:00');

    // Cross-local-midnight slot: 2026-06-15T15:00:00Z => UTC-2 is 13:00:00 (Slot 3: 12:00–16:00)
    // In Asia/Shanghai: 22:00–02:00(+1天)
    const slot3 = getArmsRaceSchedule(new Date('2026-06-15T15:00:00.000Z'), {
      localTimeZone: 'Asia/Shanghai',
    });
    expect(slot3.current.slotIndex).toBe(3);
    expect(slot3.current.serverRangeLabel).toBe('12:00–16:00');
    expect(slot3.current.localRangeLabel).toBe('22:00–02:00(+1天)');

    // Last slot rollover: 2026-06-16T01:15:00Z => UTC-2 is 2026-06-15 23:15:00 (Slot 5: 20:00–24:00)
    const slot5 = getArmsRaceSchedule(new Date('2026-06-16T01:15:00.000Z'), {
      localTimeZone: 'Asia/Shanghai',
    });
    expect(slot5.current.slotIndex).toBe(5);
    expect(slot5.current.gameDay).toBe('2026-06-15');
    expect(slot5.current.serverRangeLabel).toBe('20:00–24:00');
    expect(slot5.current.localRangeLabel).toBe('06:00–10:00');
    expect(slot5.current.msRemaining).toBe(45 * 60_000);

    expect(slot5.next.slotIndex).toBe(0);
    expect(slot5.next.gameDay).toBe('2026-06-16');
    expect(slot5.next.serverRangeLabel).toBe('00:00–04:00');
    expect(slot5.next.localRangeLabel).toBe('10:00–14:00');
  });
});

describe('Server Intelligence — Watched Servers Parsing, Scoped Union & Today-Only Radar', () => {
  it('parses flexible individual servers and multiple custom ranges, normalizing and rejecting invalid tokens', () => {
    const parsed = parseWatchedServerExpression('105, 112-118, 204');
    expect(parsed.invalidTokens).toEqual([]);
    expect(parsed.specs).toEqual([
      { kind: 'single', serverId: 105 },
      { kind: 'range', startServerId: 112, endServerId: 118 },
      { kind: 'single', serverId: 204 },
    ]);

    const normalized = parseWatchedServerExpression('State#105、#118~116；204-204');
    expect(normalized.invalidTokens).toEqual([]);
    expect(normalized.specs).toEqual([
      { kind: 'single', serverId: 105 },
      { kind: 'range', startServerId: 116, endServerId: 118 },
      { kind: 'single', serverId: 204 },
    ]);

    const withErrors = parseWatchedServerExpression('105, abc, 1-500, 204');
    expect(withErrors.specs).toEqual([
      { kind: 'single', serverId: 105 },
      { kind: 'single', serverId: 204 },
    ]);
    expect(withErrors.invalidTokens).toEqual(['abc', '1-500']);
  });

  it('expands Watched Servers and computes the strict union across all Profiles', () => {
    const specs: WatchedServerSpec[] = [
      { kind: 'single', serverId: 114 },
      { kind: 'range', startServerId: 112, endServerId: 115 },
      { kind: 'single', serverId: 105 },
    ];
    expect(expandWatchedServers(specs)).toEqual([105, 112, 113, 114, 115]);

    const union = collectAllScopedServerIds([
      {
        homeServerId: 105,
        watchedServers: [{ kind: 'range', startServerId: 112, endServerId: 114 }],
      },
      {
        homeServerId: 204,
        watchedServers: [{ kind: 'single', serverId: 113 }, { kind: 'single', serverId: 300 }],
      },
    ]);
    expect(union).toEqual([105, 112, 113, 114, 204, 300]);
  });

  it('radar highlights ONLY watched servers with Shiny Tasks today and updates on UTC-2 Game Day rollover', () => {
    const watchedServers: WatchedServerSpec[] = [
      { kind: 'range', startServerId: 105, endServerId: 108 },
    ];
    const scopedServers: Record<string, ScopedServerRecord> = {
      '105': {
        serverId: 105,
        createdAt: '2026-06-01T02:00:00.000Z', // Day 4 on 2026-06-04 -> Shiny TODAY
        source: 'cpt-hedge',
        updatedAt: '2026-06-01T00:00:00.000Z',
      },
      '106': {
        serverId: 106,
        createdAt: '2026-06-02T02:00:00.000Z', // Day 3 on 2026-06-04 -> Tomorrow (excluded!)
        source: 'cpt-hedge',
        updatedAt: '2026-06-02T00:00:00.000Z',
      },
      '107': {
        serverId: 107,
        createdAt: '2026-06-03T02:00:00.000Z', // Day 2 on 2026-06-04 -> In 2 days (excluded!)
        source: 'cpt-hedge',
        updatedAt: '2026-06-03T00:00:00.000Z',
      },
      // 108 intentionally absent (uncalibrated)
    };

    const june4Radar = evaluateWatchedServersRadar(
      watchedServers,
      scopedServers,
      new Date('2026-06-04T05:00:00.000Z'),
    );
    expect(june4Radar.shinyToday.map((item) => item.serverId)).toEqual([105]);
    expect(june4Radar.uncalibratedIds).toEqual([108]);
    expect(june4Radar.totalWatchedCount).toBe(4);
    expect(june4Radar.calibratedCount).toBe(3);

    // Next Game Day (2026-06-05 UTC-2): 106 rotates to Shiny Today, 105 drops off
    const june5Radar = evaluateWatchedServersRadar(
      watchedServers,
      scopedServers,
      new Date('2026-06-05T02:00:00.000Z'),
    );
    expect(june5Radar.shinyToday.map((item) => item.serverId)).toEqual([106]);
  });
});

describe('Server Intelligence — Exchange File Builder & Scoped Parser (ADR-0003)', () => {
  it('builds a deduplicated sorted request payload and preserves previously populated scoped servers', () => {
    const now = new Date('2026-06-15T05:00:00.000Z');
    const existing = parseRawServerExchangeDocument(
      JSON.stringify({
        schemaVersion: 1,
        requestedServerIds: [105, 999],
        fulfilledAt: '2026-06-14T10:00:00.000Z',
        source: 'cpt-hedge',
        servers: {
          '105': {
            serverId: 105,
            createdAt: '2025-10-01T02:00:00.000Z',
            source: 'cpt-hedge',
          },
          '999': {
            serverId: 999,
            createdAt: '2025-09-01T02:00:00.000Z',
            source: 'cpt-hedge',
          },
        },
      }),
    );

    const req = buildServerExchangeRequestPayload([204, 105, 112, 105], now, existing);
    expect(req.schemaVersion).toBe(SERVER_EXCHANGE_SCHEMA_VERSION);
    expect(req.requestedServerIds).toEqual([105, 112, 204]);
    expect(req.requestedAt).toBe(now.toISOString());
    // Preserves 105 (still in scope), drops 999 (no longer in scope)
    expect(Object.keys(req.servers)).toEqual(['105']);
  });

  it('parses a skill-fulfilled exchange JSON, retains ONLY target scoped servers, and extracts seasonStarts', () => {
    const exchangeJson = JSON.stringify({
      schemaVersion: 1,
      requestedServerIds: [105, 112, 204],
      requestedAt: '2026-06-15T04:50:00.000Z',
      fulfilledAt: '2026-06-15T04:55:00.000Z',
      source: 'cpt-hedge',
      servers: {
        '105': {
          serverId: 105,
          createdAt: '2025-10-01T02:00:00.000Z',
          seasonStarts: [
            { season: 1, startAt: '2026-02-01T02:00:00.000Z' },
            { season: 2, startAt: '2026-05-15T02:00:00.000Z' },
          ],
          source: 'cpt-hedge',
        },
        '112': {
          serverId: 112,
          createdAt: '2025-11-01',
          source: 'cpt-hedge',
        },
        '777': {
          serverId: 777,
          createdAt: '2025-08-01T02:00:00.000Z',
          source: 'cpt-hedge',
        },
      },
    });

    const result = parseServerExchangePayload(
      exchangeJson,
      [105, 112, 204],
      new Date('2026-06-15T05:00:00.000Z'),
      'gist-exchange',
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.transport).toBe('gist-exchange');
    expect(Object.keys(result.matchedServers).sort()).toEqual(['105', '112']);
    expect(result.matchedCount).toBe(2);
    expect(result.missingServerIds).toEqual([204]);
    expect(result.totalParsedUpstreamCount).toBe(3);
    expect(result.fulfilledAt).toBe('2026-06-15T04:55:00.000Z');
    expect(result.matchedServers['105'].seasonStarts).toEqual([
      { season: 1, startAt: '2026-02-01T02:00:00.000Z' },
      { season: 2, startAt: '2026-05-15T02:00:00.000Z' },
    ]);
    // Game day shorthand YYYY-MM-DD normalizes to 00:00 UTC-2 (02:00 UTC)
    expect(result.matchedServers['112'].createdAt).toBe('2025-11-01T02:00:00.000Z');
  });

  it('reports clear errors when exchange JSON is unfulfilled, malformed, or target list is empty', () => {
    const now = new Date('2026-06-15T05:00:00.000Z');

    const emptyTarget = parseServerExchangePayload('{}', [], now);
    expect(emptyTarget.ok).toBe(false);
    if (!emptyTarget.ok) {
      expect(emptyTarget.errorCode).toBe('no_target_servers');
    }

    const malformed = parseServerExchangePayload('not-valid-json', [105], now);
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(malformed.errorCode).toBe('parse_error');
    }

    const unfulfilled = parseServerExchangePayload(
      JSON.stringify({
        schemaVersion: 1,
        requestedServerIds: [105],
        requestedAt: '2026-06-15T04:50:00.000Z',
        servers: {},
      }),
      [105],
      now,
      'gist-exchange',
    );
    expect(unfulfilled.ok).toBe(false);
    if (!unfulfilled.ok) {
      expect(unfulfilled.errorCode).toBe('unfulfilled_exchange');
      expect(unfulfilled.message).toMatch(/Skill/);
    }
  });
});

describe('Store — Backward-Compatible Watched Servers, Scoped Servers & Manual Calibration', () => {
  it('hydrates legacy persisted state missing watchedServers and scopedServers cleanly', () => {
    const now = new Date('2026-06-15T05:00:00.000Z');
    const legacyPayload = {
      schemaVersion: 1,
      updatedAt: '2026-06-15T04:00:00.000Z',
      activeProfileId: 'p1',
      settings: {
        theme: 'dark',
        resetOffsetMinutes: 0,
        cycleAnchorWeekStart: '2026-01-05',
      },
      profiles: [
        {
          id: 'p1',
          name: '老版本主号',
          homeServerId: 105,
          avatar: { kind: 'preset', presetId: 'commander' },
          preferences: { autoSinkCompleted: false, collapsedPanels: {} },
          tasks: [],
          dailyState: { gameDay: '2026-06-15', completedTaskIds: {}, taskCounts: {} },
          updatedAt: '2026-06-15T04:00:00.000Z',
        },
      ],
    };

    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify(legacyPayload),
    });
    const hydrated = loadState(storage, now);
    expect(hydrated.profiles[0].watchedServers).toEqual([]);
    expect(hydrated.scopedServers).toEqual({});
    expect(hydrated.lastServerSyncAt).toBeUndefined();
  });

  it('manages per-Profile Watched Servers, scoped sync filtering, and manual calibration persistence', () => {
    const now = new Date('2026-06-15T05:00:00.000Z');
    let state = createInitialState(now);
    const mainId = state.activeProfileId;

    state = updateProfile(
      state,
      mainId,
      {
        name: '主号',
        homeServerId: 105,
        avatar: { kind: 'preset', presetId: 'commander' },
      },
      now,
    );
    state = addWatchedServers(
      state,
      [
        { kind: 'single', serverId: 105 },
        { kind: 'range', startServerId: 112, endServerId: 114 },
        { kind: 'single', serverId: 105 }, // duplicate should be deduped
      ],
      now,
    );
    expect(getActiveProfile(state).watchedServers).toEqual([
      { kind: 'single', serverId: 105 },
      { kind: 'range', startServerId: 112, endServerId: 114 },
    ]);

    // Add second profile with its own homeServerId (204) and isolated watchedServers
    state = createProfile(
      state,
      {
        name: '小号',
        homeServerId: 204,
        avatar: { kind: 'preset', presetId: 'tank' },
      },
      now,
    );
    expect(getActiveProfile(state).watchedServers).toEqual([]);

    // Set manual calibration on 105 before syncing
    state = setServerManualCalibration(
      state,
      105,
      {
        mode: 'shinyOffset',
        anchorGameDay: '2026-06-15',
        offsetDays: 0,
        updatedAt: now.toISOString(),
      },
      now,
    );

    // Apply sync containing scoped servers (105, 112, 204) PLUS an unrelated server (999)
    const syncTime = new Date('2026-06-15T06:00:00.000Z');
    state = applyScopedServerSync(
      state,
      {
        '105': {
          serverId: 105,
          createdAt: '2025-10-01T02:00:00.000Z',
          syncedAt: syncTime.toISOString(),
          source: 'cpt-hedge',
          updatedAt: syncTime.toISOString(),
        },
        '112': {
          serverId: 112,
          createdAt: '2025-10-02T02:00:00.000Z',
          syncedAt: syncTime.toISOString(),
          source: 'cpt-hedge',
          updatedAt: syncTime.toISOString(),
        },
        '204': {
          serverId: 204,
          createdAt: '2025-12-01T02:00:00.000Z',
          syncedAt: syncTime.toISOString(),
          source: 'cpt-hedge',
          updatedAt: syncTime.toISOString(),
        },
        '999': {
          serverId: 999,
          createdAt: '2025-01-01T02:00:00.000Z',
          syncedAt: syncTime.toISOString(),
          source: 'cpt-hedge',
          updatedAt: syncTime.toISOString(),
        },
      },
      syncTime,
    );

    // 999 must be excluded; manualCalibration on 105 must be preserved!
    expect(Object.keys(state.scopedServers).sort()).toEqual(['105', '112', '204']);
    expect(state.scopedServers['105'].createdAt).toBe('2025-10-01T02:00:00.000Z');
    expect(state.scopedServers['105'].manualCalibration?.mode).toBe('shinyOffset');
    expect(state.lastServerSyncAt).toBe(syncTime.toISOString());

    // Round-trip save & load
    const storage = createMemoryStorage();
    saveState(storage, state);
    const reloaded = loadState(storage, syncTime);
    expect(reloaded.scopedServers['105'].manualCalibration?.mode).toBe('shinyOffset');
    expect(reloaded.lastServerSyncAt).toBe(syncTime.toISOString());

    // Clear manual calibration preserves scraped createdAt
    const cleared = clearServerManualCalibration(reloaded, 105, syncTime);
    expect(cleared.scopedServers['105'].manualCalibration).toBeUndefined();
    expect(cleared.scopedServers['105'].createdAt).toBe('2025-10-01T02:00:00.000Z');

    // Remove watched server chip on main profile
    const mainProfile = cleared.profiles.find((p) => p.id === mainId)!;
    const withRemoved = removeWatchedServer(
      { ...cleared, activeProfileId: mainId },
      0,
      syncTime,
    );
    expect(mainProfile.watchedServers.length).toBe(2);
    expect(getActiveProfile(withRemoved).watchedServers).toEqual([
      { kind: 'range', startServerId: 112, endServerId: 114 },
    ]);
  });

  it('persists manual bi-weekly flip per server and fallback settings across sync, manual calibration, and storage', () => {
    const t0 = new Date('2026-06-08T05:00:00.000Z'); // Monday, 22 weeks from 2026-01-05 -> default zombie
    const t1 = new Date('2026-06-08T05:05:00.000Z');
    const t2 = new Date('2026-06-08T05:10:00.000Z');
    const storage = createMemoryStorage();

    // 1. No homeServerId -> stored on settings.biWeeklyCalibration
    let state = createInitialState(t0);
    state = flipBiWeeklyEventSchedule(state, undefined, t0);
    expect(state.settings.biWeeklyCalibration).toEqual({
      anchorWeekStart: '2026-06-08',
      cycle: 'general',
      updatedAt: t0.toISOString(),
    });
    saveState(storage, state);
    const reloadedFallback = loadState(storage, t0);
    expect(reloadedFallback.settings.biWeeklyCalibration?.cycle).toBe('general');

    // Flipping back returns to zombie
    state = flipBiWeeklyEventSchedule(reloadedFallback, undefined, t1);
    expect(state.settings.biWeeklyCalibration?.cycle).toBe('zombie');

    // 2. Per-server flip on #105 (even before createdAt is synced), isolated from #204
    const active = getActiveProfile(state);
    state = updateProfile(
      state,
      active.id,
      { name: active.name, homeServerId: 105, avatar: active.avatar },
      t1,
    );
    state = flipBiWeeklyEventSchedule(state, 105, t1);
    expect(state.scopedServers['105']?.biWeeklyCalibration).toEqual({
      anchorWeekStart: '2026-06-08',
      cycle: 'general',
      updatedAt: t1.toISOString(),
    });
    expect(state.scopedServers['204']).toBeUndefined();

    // Preserved on reload
    saveState(storage, state);
    state = loadState(storage, t1);
    expect(state.scopedServers['105']?.biWeeklyCalibration?.cycle).toBe('general');

    // Preserved across applyScopedServerSync (even when server 105 createdAt arrives!)
    state = applyScopedServerSync(
      state,
      {
        '105': {
          serverId: 105,
          createdAt: '2026-06-08T02:00:00.000Z',
          syncedAt: t2.toISOString(),
          source: 'cpt-hedge',
          updatedAt: t2.toISOString(),
        },
      },
      t2,
    );
    expect(state.scopedServers['105']?.biWeeklyCalibration?.cycle).toBe('general');
    const snapAfterSync = evaluateServerSnapshot(105, state.scopedServers['105'], t2);
    const scheduleAfterSync = getBiWeeklyEventSchedule(
      snapAfterSync.serverGameDay,
      snapAfterSync.createdGameDay,
      { calibration: state.scopedServers['105']?.biWeeklyCalibration },
    );
    expect(scheduleAfterSync.thisWeek.cycle).toBe('general');
    expect(scheduleAfterSync.isFlipped).toBe(true);

    // Preserved across setServerManualCalibration & clearServerManualCalibration
    state = setServerManualCalibration(
      state,
      105,
      { mode: 'shinyOffset', anchorGameDay: '2026-06-08', offsetDays: 0, updatedAt: t2.toISOString() },
      t2,
    );
    expect(state.scopedServers['105']?.biWeeklyCalibration?.cycle).toBe('general');
    state = clearServerManualCalibration(state, 105, t2);
    expect(state.scopedServers['105']?.biWeeklyCalibration?.cycle).toBe('general');

    // Also preserved when clearing manualCalibration on a server without createdAt
    state = updateProfile(
      state,
      active.id,
      { name: active.name, homeServerId: 305, avatar: active.avatar },
      t2,
    );
    state = flipBiWeeklyEventSchedule(state, 305, t2);
    state = setServerManualCalibration(
      state,
      305,
      { mode: 'shinyOffset', anchorGameDay: '2026-06-08', offsetDays: 1, updatedAt: t2.toISOString() },
      t2,
    );
    state = clearServerManualCalibration(state, 305, t2);
    expect(state.scopedServers['305']?.manualCalibration).toBeUndefined();
    expect(state.scopedServers['305']?.biWeeklyCalibration?.cycle).toBe('general');
  });
});
