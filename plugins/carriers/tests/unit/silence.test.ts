import { describe, expect, it } from 'vitest';
import type { CarrierCallFailure } from '../../application/carrier-calls';
import { ANSWERS_AGAIN, type Silence, silenceAfter, unansweredDaysOf } from '../../domain/silence';

const NOW = new Date('2026-12-20T10:00:00Z');
const hoursAgo = (hours: number): Date => new Date(NOW.getTime() - hours * 3_600_000);
const silent = (sinceHours: number, lastHours: number): Silence => ({
  ...{ silentSince: hoursAgo(sinceHours), unansweredAt: hoursAgo(lastHours) },
});
const AWAY: CarrierCallFailure = { kind: 'unavailable' };

describe('what a call says of the silence of its carrier (issue 746)', () => {
  it.each<[string, Silence, CarrierCallFailure | null, Silence | null]>([
    ['the first call without an answer begins it', ANSWERS_AGAIN, AWAY, silent(0, 0)],
    ['one that hangs begins it too', ANSWERS_AGAIN, { kind: 'no_answer' }, silent(0, 0)],
    ['a later one goes on with it', silent(300, 6), AWAY, silent(300, 0)],
    ['it is written once an hour', silent(300, 0.9), AWAY, null],
    ['days on which nobody asked begin it anew', silent(300, 73), AWAY, silent(0, 0)],
    ['an answer ends it', silent(300, 6), null, ANSWERS_AGAIN],
    ['a refused login is an answer', silent(300, 6), { kind: 'auth' }, ANSWERS_AGAIN],
    ['"too many requests" is an answer', silent(300, 6), { kind: 'rate_limited', retryAfterSeconds: 1 }, ANSWERS_AGAIN],
    ['an answer writes nothing when there was none', ANSWERS_AGAIN, null, null],
    ['a call that was not made says nothing', silent(300, 6), { kind: 'breaker_open' }, null],
    ['nor does an empty bucket', ANSWERS_AGAIN, { kind: 'bucket_empty', retryAfterSeconds: 1 }, null],
  ])('%s', (_case, before, failure, after) => {
    expect(silenceAfter(before, failure, NOW)).toEqual(after);
  });

  it('counts whole days between the first and the last call without an answer, not up to today', () => {
    expect(
      [ANSWERS_AGAIN, silent(24 * 14, 1), silent(24 * 14, 0), silent(24 * 40, 24 * 30)].map(unansweredDaysOf),
    ).toEqual([0, 13, 14, 10]);
  });
});
