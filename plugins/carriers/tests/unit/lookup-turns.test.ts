import { BREAKER_FAILURE_THRESHOLD, BREAKER_WINDOW_MS } from '@cod/plugin-platform-jobs';
import { describe, expect, it } from 'vitest';
import { LookupTurns } from '../../application/lookup-turns';
import { LOOKUPS_UNANSWERED_MAX, LOOKUPS_UNANSWERED_WINDOW_MS } from '../../domain/constants';
import type { ParcelPatch, ParcelRecord } from '../../domain/parcel';
import { SCOPE } from './accounts-world';
import { NOW, PARCEL } from './takeover-world';

const SEEN = { ...PARCEL, lookupAt: null } as ParcelRecord;

function turnsOf(given: { readonly unanswered?: number; readonly saved?: Partial<ParcelRecord> | null } = {}) {
  const { unanswered = 0, saved = {} } = given;
  const patches: ParcelPatch[] = [];
  const countedSince: Date[] = [];
  const locked: string[] = [];
  const turns = new LookupTurns({
    transactions: { run: (scope, work) => work(scope) },
    parcels: {
      lock: () => (locked.push('parcel'), Promise.resolve(saved === null ? null : { ...SEEN, ...saved })),
      update: (_scope, _id, patch) => (patches.push(patch), Promise.resolve()),
    },
    unconfirmed: {
      lookupsUnansweredSince: (_scope, _account, since) => (countedSince.push(since), Promise.resolve(unanswered)),
    },
    accounts: { lock: () => (locked.push('account'), Promise.resolve(null)) },
    now: () => NOW,
  });
  return { turns, patches, countedSince, locked };
}

describe('LookupTurns', () => {
  it('notes the lookup before it starts, so one asked at the same time counts it', async () => {
    const { turns, patches, countedSince, locked } = turnsOf({ unanswered: LOOKUPS_UNANSWERED_MAX - 1 });

    expect(await turns.take(SCOPE, SEEN)).toBe(true);

    expect(patches).toEqual([{ lookupAt: NOW }]);
    expect(countedSince).toEqual([new Date(NOW.getTime() - LOOKUPS_UNANSWERED_WINDOW_MS)]);
    expect(locked).toEqual(['parcel', 'account']);
  });

  it.each([
    ['the account has had its unanswered lookups', { unanswered: LOOKUPS_UNANSWERED_MAX }],
    ['another check asked about the parcel meanwhile', { saved: { lookupAt: NOW } }],
    ['the parcel was settled meanwhile', { saved: { state: 'dispatched' } as const }],
    ['the parcel is gone', { saved: null }],
  ])('gives no turn when %s', async (_name, given) => {
    const { turns, patches } = turnsOf(given);

    expect(await turns.take(SCOPE, SEEN)).toBe(false);

    expect(patches).toEqual([]);
  });

  it('gives a turn back as it was before', async () => {
    const { turns, patches } = turnsOf();

    await turns.giveBack(SCOPE, SEEN);

    expect(patches).toEqual([{ lookupAt: null }]);
  });

  it('stays under what stops every call of the account', () => {
    expect(LOOKUPS_UNANSWERED_MAX).toBeLessThan(BREAKER_FAILURE_THRESHOLD);
    expect(LOOKUPS_UNANSWERED_WINDOW_MS).toBeGreaterThanOrEqual(BREAKER_WINDOW_MS);
  });
});
