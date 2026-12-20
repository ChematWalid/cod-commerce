import { describe, expect, it } from 'vitest';
import { BuyerStandings } from '../../application/buyer-standings.service';
import { A, aRecord, listWorld, S1 } from '../fakes/customer-records';

const BANNED = '+213555123411';
const CLEAR = '+213661000101';
const UNKNOWN = '+213771000101';

describe('buyer standings (D4706)', () => {
  it("answers each phone's standing, a phone without a customer as not banned", async () => {
    // Arrange
    const world = listWorld([
      aRecord({ id: '7001', phoneE164: BANNED, isBanned: true, banReason: 'fake_orders' }),
      aRecord({ id: '7002', phoneE164: CLEAR }),
    ]);
    const standings = new BuyerStandings(world.customers);

    // Act
    const answer = await standings.byPhones(A, [BANNED, CLEAR, UNKNOWN, BANNED]);

    // Assert
    expect([...answer.entries()]).toEqual([
      [BANNED, { isBanned: true, banReason: 'fake_orders', customerId: '7001', storeIds: [S1] }],
      [CLEAR, { isBanned: false, banReason: null, customerId: '7002', storeIds: [S1] }],
      [UNKNOWN, { isBanned: false, banReason: null, customerId: null, storeIds: [] }],
    ]);
  });

  it('reads nothing for no phone', async () => {
    // Arrange
    const standings = new BuyerStandings({ standingsOf: () => Promise.reject(new Error('not asked')) });

    // Act
    const answer = await standings.byPhones(A, []);

    // Assert
    expect(answer.size).toBe(0);
  });
});
