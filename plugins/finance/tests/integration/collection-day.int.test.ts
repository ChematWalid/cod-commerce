import { type CollectionsView, FINANCE_ERROR_CODES as C, type LedgerPageView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { collectionsKit, refusalOf } from './collections-kit';

const kit = collectionsKit(851);
const { a, b, cashOf, chargesOf, collect, collected, fee, keyOf, made, newCarrier, order } = kit;

describe('money received on 31 January and typed later', () => {
  const RECEIVED_AT = '2026-01-31T09:00:00.000Z';
  const [JANUARY, FEBRUARY] = [
    { from: '2026-01-01', to: '2026-01-31' },
    { from: '2026-02-01', to: '2026-02-28' },
  ];
  const typedLater = async () => {
    const carrier = await newCarrier();
    await order(a(), carrier, 7_000);
    await fee(a(), carrier, 200);
    const walletId = await made();
    const collection = await collected(carrier, { walletId, occurredAt: RECEIVED_AT });
    const typesIn = async (days: Readonly<Record<string, string>>) => {
      const { rows } = (await kit.ledger({ walletIds: walletId, ...days })).body as LedgerPageView;
      return rows.map(({ type }) => type);
    };
    return { carrier, collection, typesIn };
  };

  it("is January's for the collection, its settled charges and its wallet, in a partition that exists", async () => {
    const { carrier, collection, typesIn } = await typedLater();

    const settled = (await chargesOf(carrier)).rows.find(({ kind }) => kind === 'settled-by-collection');
    expect([collection.occurredAt, settled?.occurredAt]).toEqual([RECEIVED_AT, RECEIVED_AT]);
    expect(Date.parse(collection.createdAt)).toBeGreaterThan(Date.parse(RECEIVED_AT));
    expect([await typesIn(JANUARY), await typesIn(FEBRUARY)]).toEqual([['carrier-payout'], []]);
    expect(await cashOf(carrier)).toMatchObject({
      ...{ held: '0', openCharges: '0', paidToday: '0' },
      lastCollection: { id: collection.id, occurredAt: RECEIVED_AT },
    });
  });

  it('counts on no day once undone, and its undo is of the day it is undone', async () => {
    const { carrier, collection, typesIn } = await typedLater();

    const undone = await kit.undoCollection(collection.id);

    expect(undone.status, undone.text).toBe(201);
    expect(undone.body).toMatchObject({ occurredAt: RECEIVED_AT });
    expect(await typesIn(JANUARY)).toEqual(['carrier-payout']);
    expect(await typesIn({})).toEqual(['undo', 'carrier-payout']);
    expect(await cashOf(carrier)).toMatchObject({ paidToday: '0', lastCollection: null });
  });

  it('is refused for tomorrow, and for an opening balance, and writes nothing', async () => {
    const carrier = await newCarrier();
    await order(a(), carrier, 2_000);
    const named = { deliveryAgentId: carrier, heldKey: await keyOf(carrier) };
    const written = await kit.writtenIn(a());

    const tomorrow = await collect({
      ...{ ...named, walletId: null, occurredAt: new Date(Date.now() + 86_400_000).toISOString() },
    });
    const opening = await kit.openBalance({
      ...{ ...named, deliveredBefore: '2026-12-20', note: 'before we began', occurredAt: RECEIVED_AT },
    });

    expect([refusalOf(tomorrow), refusalOf(opening)]).toEqual([
      [422, C.DATE_IN_FUTURE],
      [422, C.INVALID_INPUT],
    ]);
    expect(await kit.writtenIn(a())).toEqual(written);
  });

  it('is not seen by another business', async () => {
    const { collection } = await typedLater();
    await kit.store().asOwner(b());

    const { rows } = (await kit.payouts({ limit: '100' })).body as CollectionsView;
    await kit.store().asOwner(a());

    expect(rows.map(({ id }) => id)).not.toContain(collection.id);
  });
});
