import { type CompensationView, FINANCE_ERROR_CODES as C, type PostedView } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { collectionsKit, refusalOf } from './collections-kit';
import { compensationListKit, lostParcelsKit, PAID_DAY } from './compensations-kit';
import { LOST } from './held-orders-kit';
import { BUY_PRICES } from './refusals-kit';
import { refundsKit } from './refunds-kit';

const kit = collectionsKit(965);
const { a, b, chargesOf, correctFee, enter, enterCompensation, entriesOf, made, newCarrier, newId, order, sql } = kit;
const { store } = kit;
const { compensationWith } = lostParcelsKit(kit);
const { dueWith } = refundsKit(kit);
const { listOf, listed } = compensationListKit(kit);

const RECEIVED = [
  { kind: 'amount', amount: 4_000 },
  { kind: 'payment', amount: 1_500 },
] as const;
const NOT_LOST = [...RECEIVED, { kind: 'reversed', amount: null }] as const;
const payment = (walletId: string, amount: number, change = {}) => ({
  ...{ kind: 'payment', amount, walletId, method: 'cash', occurredAt: PAID_DAY },
  ...change,
});
const givenBack = (walletId: string | null, amount: number, change = {}) => ({
  ...{ kind: 'given-back', amount, walletId, occurredAt: PAID_DAY },
  ...change,
});
const entered = async (id: string, body: Readonly<Record<string, unknown>>): Promise<PostedView> => {
  const answer = await enterCompensation(id, body);
  expect(answer.status, answer.text).toBe(201);
  return answer.body as PostedView;
};

async function sentFor(
  business: BusinessFixture,
  codOrderId: string,
  goods: readonly (readonly [number, number | null])[],
) {
  const [{ id: storeId }] = business.stores;
  for (const [outQty, unitCost] of goods) {
    const [variantId, isCounted] = [newId(), unitCost !== null];
    await sql(`INSERT INTO product_variant (id, sku, "trackInventory") VALUES ($1, 'SEEDED', 'FALSE')`, [variantId]);
    await sql('INSERT INTO inventory_item ("businessId", "storeId", id, "variantId") VALUES ($1, $2, $3, $4)', [
      ...[business.businessId, storeId, newId(), variantId],
    ]);
    await sql(
      `INSERT INTO goods_out ("businessId", "storeId", id, "codOrderId", "variantId", "outQty", "unitCost", "isCounted",
         "countedVariantId") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        ...[business.businessId, storeId, newId(), codOrderId, variantId, outQty, unitCost, isCounted],
        isCounted ? variantId : null,
      ],
    );
  }
}

describe('the money of a compensation', () => {
  it('comes into the chosen wallet and leaves it, on the day given, tied to order, parcel and carrier', async () => {
    const [carrier, walletId] = [await newCarrier(), await made()];
    const id = await compensationWith(a(), carrier, NOT_LOST);

    const { id: received, isOverdrawn } = await entered(id, payment(walletId, 500, { note: 'by hand' }));
    const { id: given } = await entered(id, givenBack(walletId, 700));

    expect(isOverdrawn).toBe(false);
    expect(await entriesOf(walletId)).toMatchObject([
      { type: 'carrier-compensation', amount: '500', groupId: received, note: 'by hand' },
      { type: 'carrier-compensation-returned', amount: '-700', groupId: given },
    ]);
    const { codOrderId, parcelId, storeId } = await listed(id);
    const about = { codOrderId, parcelId, storeId, carrierAccountId: carrier, occurredAt: new Date(PAID_DAY) };
    expect(
      await sql(
        `SELECT "codOrderId"::text, "parcelId"::text, "storeId"::text, "carrierAccountId"::text, "occurredAt"
           FROM wallet_transaction WHERE "walletId" = $1`,
        [walletId],
      ),
    ).toEqual([about, about]);
  });

  it('from the next payout is on the carrier list alone, and only corrected on the compensation', async () => {
    const carrier = await newCarrier();
    const id = await compensationWith(a(), carrier, NOT_LOST);

    const posted = await entered(id, givenBack(null, 1_000));
    const [charge] = (await chargesOf(carrier)).rows;
    const refused = await correctFee(carrier, charge?.id ?? '', { amount: 100, note: 'typed wrong' });
    await entered(id, { kind: 'correction', correctsId: posted.id, amount: 900, note: 'typed wrong' });

    expect(posted).toEqual({ id: posted.id });
    expect(refusalOf(refused)).toEqual([422, C.CHARGE_OF_LOST_PARCEL]);
    const { codOrderId, parcelId } = await listed(id);
    const { rows, open } = await chargesOf(carrier);
    const about = { codOrderId, parcelId, occurredAt: PAID_DAY };
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ...about, kind: 'compensation-returned', amount: 1_000, aboutEntryId: null }),
        expect.objectContaining({ ...about, kind: 'compensation-correction', amount: -900, aboutEntryId: charge?.id }),
      ]),
    );
    expect(open).toBe('100');
  });

  it('is written once for a repeated request, whose key is refused for another body', async () => {
    const carrier = await newCarrier();
    const id = await compensationWith(a(), carrier, NOT_LOST);
    const idempotencyKey = '6f1f7c52-6a53-4f0e-8c5c-1f3f0d1a2b3c';

    const first = await entered(id, givenBack(null, 200, { idempotencyKey }));
    const again = await entered(id, givenBack(null, 200, { idempotencyKey }));
    const other = await enterCompensation(id, givenBack(null, 100, { idempotencyKey }));

    expect(again.id).toBe(first.id);
    expect(refusalOf(other)).toEqual([422, C.IDEMPOTENCY_KEY_REUSED]);
    expect((await chargesOf(carrier)).open).toBe('200');
  });
});

describe('the amount already expected, typed again', () => {
  it('writes nothing', async () => {
    const id = await compensationWith(a(), await newCarrier(), RECEIVED);

    const { id: posted } = await entered(id, { kind: 'amount', amount: 4_000, seen: 4_000 });

    expect(posted).toBeNull();
    expect((await listed(id)).entries).toHaveLength(2);
  });
});

describe('what a compensation refuses', () => {
  it('says each time what is wrong', async () => {
    const [carrier, walletId, dollars] = [await newCarrier(), await made(), await made({ currency: 'USD' })];
    const lost = await compensationWith(a(), carrier, RECEIVED);
    const notLost = await compensationWith(a(), carrier, NOT_LOST);
    const refund = await dueWith(a(), [{ kind: 'proposal', amount: 500 }]);
    const occurredAt = new Date(Date.now() + 86_400_000).toISOString();
    const kept = { kind: 'kept', amount: 1, note: 'agreed' };
    const lowered = { kind: 'amount', amount: 3_500, seen: 4_000 };

    const refused = [
      ...[await enterCompensation(lost, givenBack(walletId, 1)), await enterCompensation(lost, kept)],
      ...[await enterCompensation(notLost, givenBack(null, 1_501)), await enterCompensation(lost, lowered)],
      ...[await enterCompensation(notLost, { ...lowered, note: 'agreed' })],
      ...[await enterCompensation(lost, payment(walletId, 1, { occurredAt }))],
      ...[await enterCompensation(lost, payment(dollars, 1)), await enterCompensation(refund, payment(walletId, 1))],
      ...[
        await enter(refund, givenBack(walletId, 1)),
        await enter(refund, kept),
        await enter(lost, payment(walletId, 1)),
      ],
    ];

    expect(refused.map(refusalOf)).toEqual([
      ...[
        [409, C.COMPENSATION_NOT_REVERSED],
        [409, C.COMPENSATION_NOT_REVERSED],
      ],
      ...[
        [409, C.MORE_THAN_TO_ANSWER],
        [422, C.COMPENSATION_NOTE_REQUIRED],
      ],
      ...[
        [409, C.COMPENSATION_REVERSED],
        [422, C.DATE_IN_FUTURE],
        [422, C.CURRENCY_MISMATCH],
      ],
      ...[
        [404, C.COMPENSATION_NOT_FOUND],
        [422, C.INVALID_INPUT],
        [422, C.INVALID_INPUT],
        [404, C.REFUND_NOT_FOUND],
      ],
    ]);
  });

  it('an amount typed over another than staff saw, with the compensation as it is now', async () => {
    const id = await compensationWith(a(), await newCarrier(), RECEIVED);

    const refused = await enterCompensation(id, { kind: 'amount', amount: 5_000, seen: null });

    expect(refusalOf(refused)).toEqual([409, C.COMPENSATION_CHANGED]);
    const { compensation } = refused.body as { compensation?: CompensationView };
    expect(compensation).toMatchObject({ id, amount: 4_000, received: 1_500, left: 2_500, state: 'owed' });
    expect(compensation).not.toHaveProperty('goodsCost');
    expect(await listed(id)).toEqual({ ...compensation, goodsCost: null });
  });
});

describe('the list of compensations', () => {
  it('has those with no amount yet first, then the oldest, page by page, with what is left in all', async () => {
    await store().asOwner(b());
    const carrier = await kit.makeCarrier(b().businessId);
    const on = (dueAt: string, amount?: number) =>
      compensationWith(b(), carrier, amount === undefined ? [] : [{ kind: 'amount', amount }], { dueAt });
    const newest = await on('2026-12-05T10:00:00Z', 300);
    const oldest = await on('2026-12-01T10:00:00Z', 100);
    const [unnamed, unnamedLater] = [await on('2026-12-03T10:00:00Z'), await on('2026-12-04T10:00:00Z')];
    const middle = await on('2026-12-02T10:00:00Z', 200);
    const toAnswer = await compensationWith(b(), carrier, NOT_LOST);

    const walked: string[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const page = await listOf({ limit: '1', ...(cursor === '' ? {} : { cursor }) });
      expect(page.total).toBe('600');
      walked.push(...page.rows.map(({ id }) => id));
      cursor = page.nextCursor;
    }

    expect(walked).toEqual([unnamed, unnamedLater, oldest, middle, newest]);
    expect(await listOf({ state: 'to-answer' })).toMatchObject({
      rows: [{ id: toAnswer, left: 1_500 }],
      total: '1500',
    });
    expect(await listOf({ state: 'settled' })).toMatchObject({ rows: [], total: '0' });
    await store().asOwner(a());
  });

  it('finds the compensation of one parcel whatever its state', async () => {
    const carrier = await newCarrier();
    const ids = [
      await compensationWith(a(), carrier, RECEIVED),
      await compensationWith(a(), carrier, NOT_LOST),
      await compensationWith(a(), carrier, [{ kind: 'amount', amount: 0 }]),
    ];

    for (const id of ids) {
      const { parcelId, left } = await listed(id);
      expect(await listOf({ parcelId })).toMatchObject({ rows: [{ id }], nextCursor: null, total: String(left) });
    }
  });

  it('gives the buy price of the goods as a hint, or that it is unknown, and nothing without its key', async () => {
    const carrier = await newCarrier();
    const orders = [await order(a(), carrier, 3_500, LOST), await order(a(), carrier, 3_500, LOST)] as const;
    await sentFor(a(), orders[0], [
      [2, 1_000],
      [1, 500],
    ]);
    await sentFor(a(), orders[1], [
      [2, 1_000],
      [1, null],
    ]);
    const known = await compensationWith(a(), carrier, [], { codOrderId: orders[0] });
    const unknown = await compensationWith(a(), carrier, [], { codOrderId: orders[1] });

    const hints = [(await listed(known)).goodsCost, (await listed(unknown)).goodsCost];
    await store().signInAsMember(a(), ['finance.carrier-cash.view']);
    const blind = await listed(known);
    await store().signInAsMember(a(), ['finance.carrier-cash.view', BUY_PRICES]);
    const seeing = await listed(known);
    await store().asOwner(a());

    expect(hints).toEqual([2_500, null]);
    expect(blind).not.toHaveProperty('goodsCost');
    expect(seeing.goodsCost).toBe(2_500);
  });
});

describe('the activity of compensations', () => {
  it("is a row on the order's store that names the entry, never the amount or the note", async () => {
    const walletId = await made();
    const id = await compensationWith(a(), await newCarrier(), NOT_LOST);
    const lost = await compensationWith(a(), await newCarrier());
    const { id: typed } = await entered(lost, { kind: 'amount', amount: 7_321, seen: null, note: 'Hidden note' });
    const { id: received } = await entered(id, payment(walletId, 7_321));
    const { id: given } = await entered(id, givenBack(walletId, 654));
    const { id: kept } = await entered(id, { kind: 'kept', amount: 654, note: 'Hidden note' });
    const { id: corrected } = await entered(id, {
      ...{ kind: 'correction', correctsId: kept, amount: 654, note: 'Hidden note' },
    });

    const rows = await sql<Readonly<Record<string, unknown>>>(
      `SELECT * FROM activity_log WHERE "entityId" = ANY($1) AND "entityType" = 'compensation-entry' ORDER BY id`,
      [[typed, received, given, kept, corrected]],
    );

    const row = { storeId: a().stores[0].id, diff: {} };
    expect(rows).toMatchObject([
      { ...row, entityId: typed, action: 'finance.compensation.amount-changed' },
      { ...row, entityId: received, action: 'finance.compensation.received' },
      { ...row, entityId: given, action: 'finance.compensation.given-back' },
      { ...row, entityId: kept, action: 'finance.compensation.kept' },
      { ...row, entityId: corrected, action: 'finance.compensation.corrected' },
    ]);
    const told = rows.flatMap((one) => Object.entries(one).filter(([column]) => !/(^id|Id|At)$/.test(column)));
    expect(JSON.stringify(told)).not.toMatch(/7321|654|Hidden/);
  });
});
