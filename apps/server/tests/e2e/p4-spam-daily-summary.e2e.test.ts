import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DailySummary } from '@cod/plugin-spam';
import type { IntakeBusiness } from '../isolation/intake-world';
import { holdIn, restAs, type SpamBusiness, spamSuite } from '../isolation/spam-world';
import { E2E_PORTS } from './support/ports';

const BOOT_TIMEOUT_MS = 300_000;
const ALGIERS_EVENING = { level: 'standard', summaryEnabled: true, summaryTime: '23:30', timezone: 'Africa/Algiers' };
const NEW_YORK_EVENING = {
  level: 'standard',
  summaryEnabled: true,
  summaryTime: '20:00',
  timezone: 'America/New_York',
};
const OFF = { level: 'standard', summaryEnabled: false, summaryTime: '20:00', timezone: 'Africa/Algiers' };

/** One `spam.daily-summary` event as the outbox holds it. */
interface SummaryEvent {
  readonly storeId: string;
  readonly day: string;
  readonly heldCount: number;
}

/**
 * The daily spam summary job (P4.S5 Task 12) against the full server with a fake clock: each store gets one event per
 * store-local day, once its local summary time has passed, with its own held count, and never when its toggle is off.
 */
describe('P4 spam daily summary job', () => {
  const spam = spamSuite('p4-spam-daily-summary', E2E_PORTS.p4SpamSummary);
  let a: SpamBusiness;
  let b: SpamBusiness;

  const save = (business: SpamBusiness, store: IntakeBusiness, settings: Record<string, unknown>) =>
    restAs(spam, business.owner, store, { method: 'PUT', path: '/spam/settings', body: settings });

  const runAt = (iso: string) => spam.server.app.get(DailySummary).run(new Date(iso));

  const eventsOf = async (): Promise<SummaryEvent[]> =>
    (
      await spam.sql<SummaryEvent>(
        `SELECT "storeId"::text AS "storeId", payload->>'day' AS day, (payload->>'heldCount')::int AS "heldCount"
         FROM outbox_event WHERE topic = 'spam.daily-summary' ORDER BY id`,
      )
    ).map(({ storeId, day, heldCount }) => ({ storeId, day, heldCount }));

  beforeAll(async () => {
    ({ a, b } = await spam.init());
    await holdIn(spam, a.stores[0]);
    await holdIn(spam, a.stores[0]);
    await holdIn(spam, b.stores[0]);
    await save(a, a.stores[1], NEW_YORK_EVENING);
    await save(b, b.stores[0], ALGIERS_EVENING);
    await save(b, b.stores[1], OFF);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await spam.destroy();
  });

  it('sends one summary per store and local day, after its local time, in its zone, and never while off', async () => {
    // Arrange
    const [a0, a1] = [a.stores[0].storeId, a.stores[1].storeId];
    const [b0, b1] = [b.stores[0].storeId, b.stores[1].storeId];

    // Act: 22:00 in Algiers, 16:00 in New York.
    await runAt('2026-12-04T21:00:00.000Z');
    const firstRun = await eventsOf();
    await runAt('2026-12-04T21:00:00.000Z');
    const repeated = await eventsOf();
    // 23:45 in Algiers: B's first store reaches its 23:30.
    await runAt('2026-12-04T22:45:00.000Z');
    const lateEvening = await eventsOf();
    // 20:30 in New York on the 4th, 02:30 in Algiers on the 5th: A's second store now, the first one not again.
    await runAt('2026-12-05T01:30:00.000Z');
    const nextMorning = await eventsOf();
    // 20:00 in Algiers on the 5th: A's first store again, a new day.
    await runAt('2026-12-05T19:00:00.000Z');
    const nextDay = await eventsOf();

    // Assert
    expect(firstRun).toEqual([{ storeId: a0, day: '2026-12-04', heldCount: 2 }]);
    expect(repeated).toEqual(firstRun);
    expect(lateEvening).toEqual([...firstRun, { storeId: b0, day: '2026-12-04', heldCount: 1 }]);
    expect(nextMorning).toEqual([...lateEvening, { storeId: a1, day: '2026-12-04', heldCount: 0 }]);
    expect(nextDay).toEqual([...nextMorning, { storeId: a0, day: '2026-12-05', heldCount: 2 }]);
    expect(nextDay.map((event) => event.storeId)).not.toContain(b1);
  });

  it('marks the local day in the same row it reads, so a store is never marked without its event', async () => {
    // Act
    const rows = await spam.sql<{ storeId: string; lastSummaryOn: string }>(
      `SELECT "storeId"::text AS "storeId", to_char("lastSummaryOn", 'YYYY-MM-DD') AS "lastSummaryOn"
       FROM spam_settings WHERE "lastSummaryOn" IS NOT NULL ORDER BY "storeId"`,
    );
    const events = await eventsOf();

    // Assert
    const marked = rows.map((row) => `${row.storeId}:${row.lastSummaryOn}`).sort();
    const latestEvents = new Map(events.map((event) => [event.storeId, event.day]));
    expect(marked).toEqual([...latestEvents].map(([storeId, day]) => `${storeId}:${day}`).sort());
  });
});
