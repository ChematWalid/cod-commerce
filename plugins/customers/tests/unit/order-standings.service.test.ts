import { describe, expect, it } from 'vitest';
import { BuyerStandings } from '../../application/buyer-standings.service';
import { OrderStandings } from '../../application/order-standings.service';
import { buyerBansFake } from '../fakes/buyer-bans';
import { aCaller, aRecord, listWorld, S1, S2 } from '../fakes/customer-records';

const BANNED = '+213555123411';
const CLEAR = '+213661000101';
const UNKNOWN = '+213771000101';
/** Customers manage on S1 and spam's ban authority on every store: what the block endpoint asks (D4704). */
const BLOCKER = { view: [S1, S2], manage: [S1], spamManage: [S1, S2], viewPhone: [S1, S2] };

function standingsOver(...rows: ReturnType<typeof aRecord>[]): OrderStandings {
  return new OrderStandings(new BuyerStandings(listWorld(rows).customers), buyerBansFake());
}

const world = () =>
  standingsOver(
    aRecord({ id: '7001', phoneE164: BANNED, isBanned: true, banReason: 'fake_orders' }),
    aRecord({ id: '7002', phoneE164: CLEAR }),
  );

describe('the order pages\' buyer standings (#525)', () => {
  it('lets a caller with block authority see each standing, and block only a buyer not banned yet', async () => {
    // Act
    const answer = await world().of(aCaller(BLOCKER), [BANNED, CLEAR, UNKNOWN]);

    // Assert
    expect([...answer.entries()]).toEqual([
      [BANNED, { isBanned: true, banReason: 'fake_orders', customerId: null, canBlock: false }],
      [CLEAR, { isBanned: false, banReason: null, customerId: '7002', canBlock: true }],
      [UNKNOWN, { isBanned: false, banReason: null, customerId: null, canBlock: false }],
    ]);
  });

  it('lets a caller with orders.spam.view on every store see standings, never the customer to block', async () => {
    // Act
    const answer = await world().of(aCaller({ spamView: [S1, S2], manage: [S1] }), [BANNED, CLEAR]);

    // Assert
    expect([...answer.values()]).toEqual([
      { isBanned: true, banReason: 'fake_orders', customerId: null, canBlock: false },
      { isBanned: false, banReason: null, customerId: null, canBlock: false },
    ]);
  });

  it('tells a one-store or masked caller nothing, as spam keeps a ban from them (D4718)', async () => {
    // Act
    const oneStore = await world().of(aCaller({ spamView: [S1], manage: [S1], spamManage: [S1] }), [BANNED]);
    const noGrant = await world().of(aCaller(), [BANNED]);

    // Assert
    expect(oneStore.size).toBe(0);
    expect(noGrant.size).toBe(0);
  });

  it('offers no block where the customer never ordered in a store the caller manages', async () => {
    // Arrange
    const standings = standingsOver(aRecord({ id: '7002', phoneE164: CLEAR, storeIds: [S2] }));

    // Act
    const answer = await standings.of(aCaller(BLOCKER), [CLEAR]);

    // Assert
    expect(answer.get(CLEAR)).toEqual({ isBanned: false, banReason: null, customerId: null, canBlock: false });
  });

  it('offers no block without orders.customers.view on a store the customer ordered in: the dialog could not load', async () => {
    // Act
    const noView = await world().of(aCaller({ ...BLOCKER, view: [] }), [CLEAR]);
    const otherStore = await world().of(aCaller({ ...BLOCKER, view: [S2] }), [CLEAR]);
    const viewing = await world().of(aCaller({ ...BLOCKER, view: [S1] }), [CLEAR]);

    // Assert
    expect([noView.get(CLEAR)?.canBlock, otherStore.get(CLEAR)?.canBlock]).toEqual([false, false]);
    expect(viewing.get(CLEAR)).toMatchObject({ canBlock: true, customerId: '7002' });
  });

  it('offers no block without orders.customers.manage', async () => {
    // Act
    const answer = await world().of(aCaller({ ...BLOCKER, manage: [] }), [CLEAR]);

    // Assert
    expect(answer.get(CLEAR)).toMatchObject({ customerId: null, canBlock: false });
  });

  it('reads nothing for no phone', async () => {
    // Act
    const answer = await world().of(aCaller(BLOCKER), []);

    // Assert
    expect(answer.size).toBe(0);
  });
});
