import { type ParcelStatusEvent, toBusinessId, type TrackingStatus } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { PollAccountService } from '../../application/poll-account.service';
import {
  POLL_BATCH_PARCELS,
  POLL_CALLS_PER_RUN,
  POLL_FAILURES_PER_RUN,
  POLL_PARCELS_PER_RUN,
  POLL_UNKNOWN_ANSWERS,
} from '../../domain/poll-schedule';
import type { PollAnswer, PollMark } from '../../domain/ports/poll.port';

const NOW = new Date('2026-12-24T10:00:00.000Z');
const scope = { businessId: toBusinessId('9') };
const ACCOUNT = { accountId: '7', businessId: scope.businessId, system: 'ecotrack' };

interface Parcel {
  readonly id: string;
  readonly trackingNumber: string;
  trackingStatus: TrackingStatus;
  readonly lastEventAt: Date | null;
  readonly failedChecks: number;
  unknownChecks: number;
}
const parcelOf = (id: number, failedChecks = 0, unknownChecks = 0): Parcel => ({
  id: String(id),
  trackingNumber: `T-${String(id)}`,
  trackingStatus: 'to-desk',
  lastEventAt: NOW,
  failedChecks,
  unknownChecks,
});
const UNKNOWN = { status: null, rawStatus: '', isUnknown: true } as const;
const says = (id: number, over: Partial<ParcelStatusEvent> = {}): ParcelStatusEvent => ({
  trackingNumber: `T-${String(id)}`,
  status: 'in-transit',
  rawStatus: 'vers_wilaya',
  occurredAt: NOW.toISOString(),
  eventKey: '',
  isCurrent: true,
  ...over,
});
const answered = (...events: ParcelStatusEvent[]): PollAnswer => ({ kind: 'answered', events });
const secondsTo = (mark: PollMark | undefined): number | undefined =>
  mark?.nextCheckAt ? (mark.nextCheckAt.getTime() - NOW.getTime()) / 1000 : undefined;

/** The service over `parcels`; applying an event moves its parcel, and `poison` is a number whose events fail. */
function world(
  parcels: Parcel[],
  answer: PollAnswer | ((asked: readonly Parcel[]) => PollAnswer),
  { poison, batch }: { poison?: string; batch?: number } = {},
) {
  const due = [...parcels];
  const marks = new Map<string, PollMark>();
  const seen: string[] = [];
  let asked = 0;
  const service = new PollAccountService<Parcel>({
    transactions: { run: (tx, work) => work(tx) },
    parcels: {
      claimDue: (_scope, _account, { limit }) => Promise.resolve(due.splice(0, limit).map((parcel) => ({ ...parcel }))),
      byIds: (_scope, ids) => Promise.resolve(parcels.filter(({ id }) => ids.includes(id))),
      update: (_scope, id, mark) => Promise.resolve(void marks.set(id, mark)),
      updateAll: (_scope, ids, mark) => {
        for (const id of ids) marks.set(id, mark);
        return Promise.resolve();
      },
    },
    carrier: {
      batchOf: () => batch,
      ask: (_scope, _account, named) => {
        asked += 1;
        return Promise.resolve(typeof answer === 'function' ? answer(named) : answer);
      },
    },
    events: {
      apply: (_scope, _account, events) => {
        for (const { trackingNumber, status } of events) {
          if (trackingNumber === poison) return Promise.reject(new TypeError('ours'));
          const parcel = parcels.find((candidate) => candidate.trackingNumber === trackingNumber);
          if (parcel !== undefined && status !== null) parcel.trackingStatus = status;
        }
        return Promise.resolve(events.length);
      },
    },
    signals: {
      polling: (work) => work(),
      asked: ({ result, why }) => void seen.push(`asked ${result} ${why}`),
      checked: (_system, result) => void seen.push(result),
      faulted: ({ parcelId, error }) => void seen.push(`fault ${parcelId} ${error}`),
    },
    now: () => NOW,
    random: () => 0,
  });
  return { run: () => service.run(scope, ACCOUNT), marks, seen, asked: () => asked };
}

describe('the poll of one account', () => {
  it('asks nothing when no parcel is due', async () => {
    const { run, asked } = world([], answered());

    await run();

    expect(asked()).toBe(0);
  });

  it('checks each parcel again at the interval of the stage it is at now', async () => {
    // Arrange
    const { run, marks, seen } = world(
      [parcelOf(1), parcelOf(2, 3)],
      answered(says(1, { status: 'out-for-delivery' }), says(2, { status: 'to-desk' })),
    );

    // Act
    await run();

    // Assert: the second parcel, asked about in vain before, has a question of its own.
    expect(seen).toEqual(['asked answered none', 'moved', 'asked answered none', 'same']);
    expect(marks.get('1')).toEqual({
      nextCheckAt: expect.any(Date) as Date,
      lastCheckedAt: NOW,
      failedChecks: 0,
      unknownChecks: 0,
    });
    expect(secondsTo(marks.get('1'))).toBe(1800);
    expect(marks.get('2')?.failedChecks).toBe(0);
  });

  it('asks an ended parcel again much later, and one gone at the carrier never', async () => {
    const { run, marks, seen } = world(
      [parcelOf(1), parcelOf(2)],
      answered(says(1, { status: 'delivered' }), says(2, { status: null, rawStatus: '', isGone: true })),
    );

    await run();

    expect(seen).toEqual(['asked answered none', 'moved', 'gone']);
    expect(secondsTo(marks.get('1'))).toBe(172_800);
    expect(marks.get('2')).toMatchObject({ nextCheckAt: null, carrierDeletedAt: NOW });
  });

  it('stops asking about parcels that ended long ago, and goes on with the others', async () => {
    const longAgo = new Date(NOW.getTime() - 15 * 86_400_000);
    const over = { ...parcelOf(1), trackingStatus: 'delivered' as const, lastEventAt: longAgo };
    const { run, marks, asked } = world([over, parcelOf(2)], answered(says(2)), { batch: 1 });

    await run();

    expect(marks.get('1')).toEqual({ checksStoppedAt: NOW });
    expect(asked()).toBe(1);
    expect(marks.get('2')).toMatchObject({ lastCheckedAt: NOW });
  });

  it('takes a parcel for gone only once its carrier has said often enough that it has none', async () => {
    // Arrange
    const last = POLL_UNKNOWN_ANSWERS - 1;
    const { run, marks, seen } = world(
      [parcelOf(1), parcelOf(2, 0, last - 1), parcelOf(3, 0, last)],
      answered(says(1, UNKNOWN), says(2, UNKNOWN), says(3, UNKNOWN)),
    );

    // Act
    await run();

    // Assert
    expect(seen).toEqual(['asked answered none', 'unknown', 'unknown', 'gone']);
    expect(marks.get('1')).toMatchObject({ unknownChecks: 1, failedChecks: 0 });
    expect(marks.get('1')?.carrierDeletedAt).toBeUndefined();
    expect(secondsTo(marks.get('1'))).toBe(21_600);
    expect(marks.get('2')?.carrierDeletedAt).toBeUndefined();
    expect(marks.get('3')).toMatchObject({ nextCheckAt: null, carrierDeletedAt: NOW });
  });

  it('counts from what it is now when news of the parcel came while the carrier was asked', async () => {
    // Arrange
    const parcel = parcelOf(1, 0, POLL_UNKNOWN_ANSWERS - 1);
    const { run, marks } = world([parcel], () => {
      parcel.unknownChecks = 0;
      return answered(says(1, UNKNOWN));
    });

    // Act
    await run();

    // Assert
    expect(marks.get('1')).toMatchObject({ unknownChecks: 1 });
    expect(marks.get('1')?.carrierDeletedAt).toBeUndefined();
  });

  it('starts counting again when the carrier has the parcel after all', async () => {
    const { run, marks } = world([parcelOf(1, 0, POLL_UNKNOWN_ANSWERS - 1)], answered(says(1)));

    await run();

    expect(marks.get('1')).toMatchObject({ unknownChecks: 0, nextCheckAt: expect.any(Date) as Date });
  });

  it.each<[string, PollAnswer]>([
    ['an outage', { kind: 'failed', why: 'unavailable' }],
    ['a pause', { kind: 'paused', seconds: 90, why: 'rate_limited' }],
    ['an answer without the parcel', answered()],
  ])('never counts %s as "no such parcel"', async (_name, answer) => {
    const { run, marks } = world([parcelOf(1, 0, POLL_UNKNOWN_ANSWERS - 1)], answer);

    await run();

    expect(marks.get('1')?.nextCheckAt).not.toBeNull();
    expect(marks.get('1')).not.toHaveProperty('unknownChecks');
    expect(marks.get('1')).not.toHaveProperty('carrierDeletedAt');
  });

  it('checks a parcel the answer leaves out later and later, and never takes it for gone', async () => {
    const { run, marks, seen } = world([parcelOf(1, 1)], answered());

    await run();

    expect(seen.at(-1)).toBe('missing');
    expect(marks.get('1')).toEqual({ nextCheckAt: expect.any(Date) as Date, failedChecks: 2 });
    expect(secondsTo(marks.get('1'))).toBe(1200);
  });

  it('goes on with the other parcels when the events of one cannot be applied', async () => {
    const { run, marks, seen } = world([parcelOf(1), parcelOf(2)], answered(says(1), says(2)), { poison: 'T-1' });

    await run();

    expect(seen).toEqual(['asked answered none', 'fault 1 TypeError', 'failed', 'moved']);
    expect(marks.get('1')?.failedChecks).toBe(1);
    expect(marks.get('2')?.failedChecks).toBe(0);
  });

  it.each([
    ['waits as long as the carrier wants, without counting it', { kind: 'paused', seconds: 90 }, 90],
    ['leaves the parcels due when the account could not be asked', { kind: 'skipped' }, 0],
  ] as const)('%s', async (_name, answer, seconds) => {
    const full = Array.from({ length: POLL_BATCH_PARCELS + 1 }, (_, index) => parcelOf(index + 1));
    const { run, marks, asked } = world(full, { ...answer, why: 'test' });

    await run();

    expect(asked()).toBe(1);
    expect(marks.size).toBe(POLL_BATCH_PARCELS);
    expect(secondsTo(marks.get('1'))).toBe(seconds);
    expect(marks.get('1')?.failedChecks).toBeUndefined();
  });

  it('stops after a few questions in vain, and backs off', async () => {
    const many = Array.from({ length: POLL_PARCELS_PER_RUN }, (_, index) => parcelOf(index + 1));
    const { run, marks, asked } = world(many, { kind: 'failed', why: 'test' });

    await run();

    expect(asked()).toBe(POLL_FAILURES_PER_RUN);
    expect(secondsTo(marks.get('1'))).toBe(600);
    expect(marks.get('1')?.failedChecks).toBe(1);
  });

  it('leaves behind only the parcel that spoils every question it is in', async () => {
    // Arrange: forty parcels were asked about together, once in vain.
    const parcels = Array.from({ length: 40 }, (_, index) => parcelOf(index + 1, 1));
    const { run, marks, asked } = world(parcels, (named) =>
      named.some(({ id }) => id === '7')
        ? { kind: 'failed', why: 'unavailable' }
        : answered(...named.map(({ id }) => says(Number(id)))),
    );

    // Act
    await run();

    // Assert
    expect(asked()).toBe(4);
    expect([...marks.values()].filter(({ failedChecks }) => failedChecks === 0)).toHaveLength(30);
    expect(marks.get('7')?.failedChecks).toBe(2);
  });

  it.each([
    ['a hundred parcels a call', undefined, POLL_PARCELS_PER_RUN / POLL_BATCH_PARCELS],
    ['one parcel a call', 1, POLL_CALLS_PER_RUN],
  ])('stops at its share of the account rate with %s', async (_name, batch, calls) => {
    const many = Array.from({ length: POLL_PARCELS_PER_RUN + POLL_BATCH_PARCELS }, (_, index) => parcelOf(index + 1));
    const { run, asked } = world(many, answered(), batch === undefined ? {} : { batch });

    await run();

    expect(asked()).toBe(calls);
  });
});
