import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { AcceptanceStandingReader } from '../../application/acceptance-standing';
import type { ReturnedOrder } from '../../domain/ports/returned-orders.port';
import type { ReturnRecord } from '../../domain/ports/returns-store.port';
import { anOrder, NOW } from './corrected-returns-world';

const MEMBER = {
  caller: { scope: { businessId: toBusinessId('1') } },
  seesPayout: true,
} as unknown as Parameters<AcceptanceStandingReader['limitsOf']>[0];
const ORDER = anOrder('5', { status: 'Delivered', deliveredAt: NOW });
const FAILED_EXCHANGE = { id: '9', kind: 'exchange', state: 'void', items: [] } as unknown as ReturnRecord;

describe('an earlier exchange of the order (D6605)', () => {
  const blockWhen = (exchange: ReturnedOrder, stillOut: readonly string[]) =>
    new AcceptanceStandingReader(
      {
        orders: { find: () => Promise.resolve(null) },
        parcels: {
          mayStillArrive: (_scope, id) => Promise.resolve(stillOut.includes(id)),
          nameEnd: () => Promise.resolve(),
        },
      },
      {
        settlePlanned: () => Promise.resolve([]),
        standingOf: () => Promise.resolve({ returns: [] }),
        exchangeOf: () => Promise.resolve(exchange),
      },
    ).limitsOf(MEMBER, { order: ORDER, returns: [FAILED_EXCHANGE] });
  const cancelled = anOrder('6', { status: 'Cancelled', dispatchedAt: null, exchangeCredit: 1_000 });

  it.each([
    ['blocks while its parcel may still be delivered', ['6'], 'exchanged'],
    ['is no obstacle once it failed for good', [], null],
  ])('%s', async (_case, stillOut, block) => {
    expect(await blockWhen(cancelled, stillOut)).toEqual({ blocked: block, onlyEverything: false });
  });
});
