import {
  BUSINESS_TIME_ZONE,
  type CollectionsView,
  type CollectionView,
  dayOf,
  daysAfter,
  FINANCE_ERROR_CODES as C,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CarrierChargeEntryEntity } from '../../infrastructure/charges/carrier-charge-entry.entity';
import { OPENING_CHARGE_CASES } from '../fakes/opening-charge-cases';
import { collectionsKit, refusalOf } from './collections-kit';
import { lostParcelsKit } from './compensations-kit';
import { aCoverage } from './coverage-seed';
import { DELIVERED, RETURNED } from './held-orders-kit';

const kit = collectionsKit(954);
const {
  a,
  b,
  cashOf,
  chargesOf,
  collected,
  coverageOf,
  entriesOf,
  fee,
  keyOf,
  made,
  newCarrier,
  order,
  ordersOf,
  payouts,
  payoutStateOf,
  undoCollection,
} = kit;
const { givenBackEntry } = lostParcelsKit(kit);

describe('undoing a payout', () => {
  it('holds the orders and opens the charges again, keeps both ledger rows, and can be collected again', async () => {
    const carrier = await newCarrier();
    const id = await order(a(), carrier, 7_000);
    await fee(a(), carrier, 200);
    const walletId = await made();
    const { id: collectionId } = await collected(carrier, { walletId });

    const undone = await undoCollection(collectionId);

    expect(undone.status, undone.text).toBe(201);
    expect(undone.body).toMatchObject({ id: collectionId, undoNote: 'counted twice', isOverdrawn: false });
    expect(await payoutStateOf(id)).toBeNull();
    expect(await coverageOf(collectionId)).toMatchObject([{ codOrderId: id, isStanding: false }]);
    expect((await entriesOf(walletId)).map(({ type, amount }) => [type, amount])).toEqual([
      ['carrier-payout', '6800'],
      ['undo', '-6800'],
    ]);
    expect(await cashOf(carrier)).toMatchObject({ balance: '6800', openCharges: '200', paidToday: '0' });
    expect(refusalOf(await undoCollection(collectionId))).toEqual([409, C.COLLECTION_ALREADY_UNDONE]);
    expect(await collected(carrier)).toMatchObject({ charges: 200, receivedAmount: 6_800 });
  });

  it('is refused into a wallet archived since, naming it, and for an unknown payout', async () => {
    const carrier = await newCarrier();
    await order(a(), carrier, 2_000);
    const walletId = await made({ name: 'Drawer' });
    const { id } = await collected(carrier, { walletId });
    await kit.record({ kind: 'spend', walletId, amount: 2_000 });
    expect((await kit.update(walletId, { archived: true })).status).toBe(200);

    const refused = await undoCollection(id);

    expect(refusalOf(refused)).toEqual([409, C.WALLET_ARCHIVED]);
    expect(refused.body).toMatchObject({ wallet: { id: walletId, name: 'Drawer' } });
    expect(refusalOf(await undoCollection('9007199254740881'))).toEqual([404, C.COLLECTION_NOT_FOUND]);
    expect(refusalOf(await undoCollection('x'))).toEqual([404, C.COLLECTION_NOT_FOUND]);
  });

  it('leaves the state of an order released since alone, and takes back what was owed for it', async () => {
    const carrier = await newCarrier();
    const [released, other] = [await order(a(), carrier, 2_000), await order(a(), carrier, 3_000)];
    const { id } = await collected(carrier);
    await kit.sql(`UPDATE carrier_collection_order SET "releasedAt" = now() WHERE "codOrderId" = $1`, [released]);
    const [coverage] = await kit.sql<{ id: string }>(
      `SELECT id::text FROM carrier_collection_order WHERE "codOrderId" = $1`,
      [released],
    );
    const entry = (kind: string, amount: number, about: string | null) => {
      const entryId = String(BigInt(coverage?.id ?? '0') + (about === null ? 1n : 2n));
      return kit
        .sql(
          `INSERT INTO carrier_charge_entry ("businessId", id, "carrierAccountId", kind, amount, "occurredAt", "createdAt",
             "coverageId", "aboutEntryId") VALUES ($1, $2, $3, $4, $5, now(), now(), $6, $7)`,
          [a().businessId, entryId, carrier, kind, amount, coverage?.id, about],
        )
        .then(() => entryId);
    };
    const owedBack = await entry('payout-owed-back', 2_000, null);
    await entry('payout-owed-back-correction', -500, owedBack);
    await kit.sql(`UPDATE cod_order SET "payoutState" = 'withdrawn' WHERE id = $1`, [released]);

    expect((await undoCollection(id)).status).toBe(201);

    expect((await chargesOf(carrier)).open).toBe('0');
    expect(await Promise.all([released, other].map(payoutStateOf))).toEqual(['withdrawn', null]);
  });
});

describe('the opening balance of a carrier', () => {
  it('settles what ended before the day, once, without a ledger row', async () => {
    const carrier = await newCarrier();
    const old = DELIVERED.replace('2026-12-10', '2026-11-20');
    const ids = [
      await order(a(), carrier, 2_000, old),
      await order(
        a(),
        carrier,
        4_000,
        `${RETURNED.replace('2026-12-10', '2026-11-21')}, "acceptanceId" = 1, "acceptanceVersion" = 1, "returnedCash" = 500`,
      ),
      await order(a(), carrier, 3_000),
    ];
    await fee(a(), carrier, 200, '2026-11-21T10:00:00Z');
    const day = { deliveredBefore: '2026-12-01' };
    const shown = await ordersOf(carrier, day);
    const body = { deliveryAgentId: carrier, ...day, heldKey: shown.heldKey, note: 'before we began' };

    const opened = await kit.openBalance(body);

    expect(shown).toMatchObject({ amount: '2500', orderCount: 2, charges: '200' });
    expect(opened.status, opened.text).toBe(201);
    expect(opened.body).toMatchObject({ isOpeningBalance: true, receivedAmount: 2_300, difference: 0, walletId: null });
    expect(await Promise.all(ids.map(payoutStateOf))).toEqual(['paid', 'paid', null]);
    expect(await cashOf(carrier)).toMatchObject({ balance: '3000', paidToday: '0', lastCollection: null });
    expect(refusalOf(await kit.openBalance({ ...body, heldKey: await keyOf(carrier) }))).toEqual([
      ...[409, C.OPENING_BALANCE_RECORDED],
    ]);
    await undoCollection((opened.body as CollectionView).id);
    expect((await kit.openBalance({ ...body, heldKey: await keyOf(carrier) })).status).toBe(201);
  });
});

describe('what an opening balance settles', () => {
  const DAY = { deliveredBefore: '2026-12-01' };
  const opened = async (carrier: string, change: object = {}) => {
    const { heldKey, charges } = await ordersOf(carrier, DAY);
    const body = { deliveryAgentId: carrier, ...DAY, heldKey, note: 'before we began', ...change };
    return { shown: Number(charges), answer: await kit.openBalance(body) };
  };
  const chargesSettled = async (carrier: string) => {
    const { shown, answer } = await opened(carrier);
    expect(answer.status, answer.text).toBe(201);
    return [shown, (answer.body as CollectionView).charges];
  };
  const OLD = DELIVERED.replace('2026-12-10', '2026-11-20');

  it.each(OPENING_CHARGE_CASES)('is, and is shown as, its part of %s', async (_case, entries, settled) => {
    const carrier = await newCarrier();
    await order(a(), carrier, 2_000, OLD);
    const scope = await kit.scopeOf(a().businessId);
    const ids: string[] = [];
    for (const { aboutIndex, amount, ...entry } of entries) {
      const id = kit.newId();
      const dueEntryId = entry.kind.startsWith('compensation-') ? await givenBackEntry(a(), carrier) : null;
      const coverageId = entry.kind === 'payout-owed-back' ? await aCoverage(kit, a().businessId, carrier) : null;
      const aboutEntryId = aboutIndex === undefined ? null : ids[aboutIndex];
      await kit.rowsOf(CarrierChargeEntryEntity).insert(scope, {
        ...{
          id,
          carrierAccountId: carrier,
          amount: String(amount),
          createdAt: new Date(),
          coverageId,
          aboutEntryId,
          dueEntryId,
        },
        ...entry,
      });
      ids.push(id);
    }

    expect(await chargesSettled(carrier)).toEqual([settled, settled]);
  });

  it('leaves a later fee alone when the earlier one was already settled by a payout', async () => {
    const carrier = await newCarrier();
    await fee(a(), carrier, 500, '2026-11-10T10:00:00Z');
    await order(a(), carrier, 500);
    await collected(carrier);
    await order(a(), carrier, 2_000, OLD);
    await fee(a(), carrier, 300, '2026-12-12T10:00:00Z');

    expect(await chargesSettled(carrier)).toEqual([0, 0]);
  });

  it('takes an earlier fee whose payment in cash was undone since', async () => {
    const carrier = await newCarrier();
    await fee(a(), carrier, 500, '2026-11-10T10:00:00Z');
    const paid = await kit.payCharges(carrier, { walletId: await made(), amount: 500 });
    expect(paid.status, paid.text).toBe(201);
    const [payment] = (await chargesOf(carrier)).rows;
    expect((await kit.undoPayment(carrier, payment?.id ?? '', { note: 'not paid' })).status).toBe(201);

    expect(await chargesSettled(carrier)).toEqual([500, 500]);
  });

  it('is refused when a fee was paid and another came since it was read, though as much is open', async () => {
    const carrier = await newCarrier();
    await order(a(), carrier, 2_000, OLD);
    await fee(a(), carrier, 500, '2026-11-10T10:00:00Z');
    const { heldKey } = await ordersOf(carrier, DAY);
    expect((await kit.payCharges(carrier, { walletId: await made(), amount: 500 })).status).toBe(201);
    await fee(a(), carrier, 500);

    const { answer } = await opened(carrier, { heldKey });

    expect(refusalOf(answer)).toEqual([409, C.HELD_CHANGED]);
    expect(answer.body).toMatchObject({ held: { openCharges: '500', heldKey: await keyOf(carrier) } });
    expect((await cashOf(carrier))?.heldKey).toBe(await keyOf(carrier));
  });

  it('leaves out by name, keeps held what was left out, and ignores an order of another business', async () => {
    const carrier = await newCarrier();
    const unknown = await order(a(), carrier, 1_000, OLD.replace('"endId" = 1', '"endId" = NULL'));
    const known = await order(a(), carrier, 2_000, OLD);
    const theirs = await order(b(), await kit.makeCarrier(b().businessId), 700, OLD);

    const refused = (await opened(carrier)).answer;
    const { answer } = await opened(carrier, { leaveOutOrderIds: [unknown, theirs] });

    expect(refusalOf(refused)).toEqual([409, C.PARCEL_END_UNKNOWN]);
    expect(refused.body).toMatchObject({ orders: [{ id: unknown }] });
    expect(answer.body).toMatchObject({ coveredAmount: 2_000, orderCount: 1 });
    expect(await Promise.all([unknown, known, theirs].map(payoutStateOf))).toEqual([null, 'paid', null]);
    expect((await ordersOf(carrier)).rows.map(({ id }) => id)).toEqual([unknown]);
  });

  it('is refused for a day after today', async () => {
    const carrier = await newCarrier();
    await order(a(), carrier, 2_000);
    const tomorrow = daysAfter(dayOf(new Date(), BUSINESS_TIME_ZONE), 1);

    expect(refusalOf((await opened(carrier, { deliveredBefore: tomorrow })).answer)).toEqual([422, C.INVALID_INPUT]);
  });
});

describe('the payouts', () => {
  it('come by the day the money was received, not by when they were typed, and no page repeats or skips one', async () => {
    const carrier = await newCarrier();
    const received = async (occurredAt?: string) => {
      await order(a(), carrier, 1_000);
      return (await collected(carrier, occurredAt === undefined ? {} : { occurredAt })).id;
    };
    const today = await received();
    const sameDay = [await received('2026-01-31T09:00:00Z'), await received('2026-01-31T09:00:00Z')];
    const earlier = await received('2026-01-30T09:00:00Z');
    const mine = new Set([today, ...sameDay, earlier]);

    const shown: string[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const page: CollectionsView = (await payouts({ limit: '1', ...(cursor === '' ? {} : { cursor }) }))
        .body as CollectionsView;
      shown.push(...page.rows.map(({ id }) => id));
      cursor = page.nextCursor;
    }

    expect(shown.filter((id) => mine.has(id))).toEqual([today, ...sameDay.reverse(), earlier]);
  });

  it('come newest first, page by page, undone ones included', async () => {
    const carrier = await newCarrier();
    await order(a(), carrier, 1_000);
    const { id: older } = await collected(carrier);
    await undoCollection(older);
    const { id: newer } = await collected(carrier);

    const first = (await payouts({ limit: '1' })).body as CollectionsView;
    const second = (await payouts({ limit: '1', cursor: first.nextCursor ?? '' })).body as CollectionsView;

    expect([first.rows, second.rows]).toMatchObject([
      [{ id: newer, undoneAt: null }],
      [{ id: older, undoneAt: expect.any(String) as string }],
    ]);
  });
});
