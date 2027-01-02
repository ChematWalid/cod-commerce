import {
  type CarrierCashSummaryView,
  type CollectionsView,
  type CollectionView,
  FINANCE_ERROR_CODES as C,
  FINANCE_ROUTES as R,
  type HeldOrdersView,
  type PermissionKey,
} from '@cod/shared';
import type { BusinessFixture, StoreRestAnswer } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { financeApiKit } from './finance-api-kit';
import { heldOrdersKit } from './held-orders-kit';
import { BUY_PRICES, EVERY_KEY, refusalsKit } from './refusals-kit';

const kit = financeApiKit(952);
const { a, b, store, cashSummary, heldOrders, payouts, collect, openBalance, previewCollection, undoCollection } = kit;
const { refusedWithoutAWrite, anonymously, without } = refusalsKit(kit);
const { order } = heldOrdersKit(kit, 952_000);

interface Rows {
  readonly carrier: string;
  readonly wallet: string;
  readonly collection: string;
  readonly heldKey: string;
}

interface Route {
  readonly name: string;
  readonly needs: readonly PermissionKey[];
  readonly call: (rows: Rows) => Promise<StoreRestAnswer>;
}

const VIEW = 'finance.carrier-cash.view';
const WRITES: readonly Route[] = [
  {
    name: 'record a payout',
    needs: ['finance.collections.record', VIEW],
    call: ({ carrier, wallet, heldKey }) => collect({ deliveryAgentId: carrier, walletId: wallet, heldKey }),
  },
  {
    name: 'record an opening balance',
    needs: ['finance.carrier-balance.correct', VIEW],
    call: ({ carrier, heldKey }) =>
      openBalance({ deliveryAgentId: carrier, deliveredBefore: '2026-12-20', heldKey, note: 'before we began' }),
  },
  {
    name: 'undo a payout',
    needs: ['finance.collections.undo', VIEW],
    call: ({ collection }) => undoCollection(collection),
  },
];
const ROUTES: readonly Route[] = [
  { name: 'see what carriers hold', needs: [VIEW], call: () => cashSummary() },
  { name: 'list held orders', needs: [VIEW], call: ({ carrier }) => heldOrders(carrier) },
  { name: 'list payouts', needs: [VIEW], call: () => payouts() },
  {
    name: 'work out a payout',
    needs: ['finance.collections.record', VIEW],
    call: ({ carrier, heldKey }) => previewCollection({ deliveryAgentId: carrier, heldKey }),
  },
  {
    name: 'work out an opening balance',
    needs: ['finance.carrier-balance.correct', VIEW],
    call: ({ carrier, heldKey }) =>
      previewCollection({ deliveryAgentId: carrier, deliveredBefore: '2026-12-20', heldKey }),
  },
  ...WRITES,
];
const MISSING_ONE = ROUTES.flatMap((route) => route.needs.map((missing) => ({ ...route, missing })));
const WRITE_KEYS = [...WRITES.map(({ needs: [own] }) => own), 'finance.carrier-charges.pay'] as const;
const OTHERS_KEYS = WRITES.flatMap(({ needs: [own], ...route }) =>
  WRITE_KEYS.filter((key) => key !== undefined && key !== own).map((held) => ({ ...route, held })),
);
const UNKNOWN = '9007199254740881';

let rows: Rows;
let rowsOfB: Rows;

async function seeded(business: BusinessFixture): Promise<Rows> {
  await store().asOwner(business);
  const [carrier, wallet] = [await kit.makeCarrier(business.businessId), await kit.made()];
  const paidCarrier = await kit.makeCarrier(business.businessId);
  const keyOf = async (id: string) => ((await heldOrders(id)).body as HeldOrdersView).heldKey;
  await order(business, paidCarrier, 1_000);
  const paid = await collect({ deliveryAgentId: paidCarrier, walletId: wallet, heldKey: await keyOf(paidCarrier) });
  expect(paid.status, paid.text).toBe(201);
  await order(business, carrier, 2_000);
  return { carrier, wallet, collection: (paid.body as CollectionView).id, heldKey: await keyOf(carrier) };
}

beforeAll(async () => {
  rows = await seeded(a());
  rowsOfB = await seeded(b());
});

describe('who may use a route of carrier cash', () => {
  it.each(ROUTES)('$name: refuses a caller who is not signed in', async ({ call }) => {
    await anonymously();

    await refusedWithoutAWrite(() => call(rows), 403);
  });

  it.each(MISSING_ONE)('$name: refuses a member with every finance key but $missing', async ({ call, missing }) => {
    await without(missing);

    await refusedWithoutAWrite(() => call(rows), 403);
  });

  it.each(OTHERS_KEYS)('$name: is not opened by $held', async ({ call, held }) => {
    await store().signInAsMember(a(), [held as PermissionKey, VIEW]);

    await refusedWithoutAWrite(() => call(rows), 403);
  });

  it.each(WRITES)('$name: is not opened by the view key alone', async ({ call }) => {
    await store().signInAsMember(a(), [VIEW]);

    await refusedWithoutAWrite(() => call(rows), 403);
  });

  it.each(ROUTES)('$name: refuses a member with every key on one store of two', async ({ call }) => {
    await store().signInAsMember(a(), EVERY_KEY, [a().stores[0]]);

    await refusedWithoutAWrite(() => call(rows), 403);
  });

  it.each(ROUTES)('$name: takes a member who holds just what it needs', async ({ call, needs }) => {
    const own = await seeded(a());
    await store().signInAsMember(a(), needs);

    const answer = await call(own);

    expect(answer.status, answer.text).toBeLessThan(300);
  });

  it.each<[string, Partial<Record<keyof Rows, true>>, string]>([
    ['list held orders', { carrier: true }, C.CARRIER_NOT_FOUND],
    ['work out a payout', { carrier: true }, C.CARRIER_NOT_FOUND],
    ['work out an opening balance', { carrier: true }, C.CARRIER_NOT_FOUND],
    ['record a payout', { carrier: true }, C.CARRIER_NOT_FOUND],
    ['record a payout', { wallet: true }, C.WALLET_NOT_FOUND],
    ['record an opening balance', { carrier: true }, C.CARRIER_NOT_FOUND],
    ['undo a payout', { collection: true }, C.COLLECTION_NOT_FOUND],
  ])("%s: answers another business's %j as an unknown one", async (name, named, code) => {
    await store().asOwner(a());
    const fields = Object.keys(named) as (keyof Rows)[];
    const naming = (id: (field: keyof Rows) => string): Rows => ({
      ...rows,
      ...Object.fromEntries(fields.map((field) => [field, id(field)])),
    });
    const call = ROUTES.find((route) => route.name === name)?.call;
    if (call === undefined) throw new Error(`no route ${name}`);

    const foreign = await refusedWithoutAWrite(() => call(naming((field) => rowsOfB[field])), 404);
    const unknown = await call(naming(() => UNKNOWN));

    expect(foreign.body).toMatchObject({ code });
    expect(foreign.body).toEqual(unknown.body);
  });

  it("shows none of another business's cash or payouts", async () => {
    await store().asOwner(a());

    const { carriers } = (await cashSummary()).body as CarrierCashSummaryView;
    const { rows: collections } = (await payouts({ limit: '100' })).body as CollectionsView;
    const shown = [
      ...carriers.map(({ carrierAccountId }) => carrierAccountId),
      ...collections.flatMap(({ id, carrierAccountId, walletId }) => [id, carrierAccountId, walletId]),
    ];

    expect(shown).toEqual(expect.arrayContaining([rows.carrier, rows.collection, rows.wallet]));
    for (const theirs of [rowsOfB.carrier, rowsOfB.collection, rowsOfB.wallet]) expect(shown).not.toContain(theirs);
  });

  it.each([R.collections, R.collectionPreview, R.openingBalance, R.collectionUndo])(
    'POST %s refuses a body that does not say it is JSON',
    async (route) => {
      await store().asOwner(a());

      const path = route.replace(':collectionId', rows.collection);
      const answer = await store().restRaw('POST', path, new TextEncoder().encode('{}'), {
        'Content-Type': 'text/plain',
      });

      expect(answer.status).toBe(415);
    },
  );

  it('tells who undoes whether the wallet is overdrawn only when they see balances', async () => {
    const [first, second] = [await seeded(a()), await seeded(a())];
    const undoes = ['finance.collections.undo', VIEW] as const;
    await store().signInAsMember(a(), undoes);
    const blind = await undoCollection(first.collection);
    await store().signInAsMember(a(), [...undoes, 'finance.wallets.view', BUY_PRICES]);
    const seeing = await undoCollection(second.collection);

    expect([blind, seeing].map(({ status }) => status)).toEqual([201, 201]);
    expect(blind.body).not.toHaveProperty('isOverdrawn');
    expect(seeing.body).toMatchObject({ isOverdrawn: false });
  });

  it('records each write in the activity log by its id alone', async () => {
    const written = await kit.sql<{ action: string; entityId: string; diff: unknown }>(
      `SELECT action, "entityId", diff FROM activity_log WHERE "businessId" = $1 AND "entityId" = $2`,
      [a().businessId, rows.collection],
    );

    expect(written).toEqual([{ action: 'finance.carrier-collection.recorded', entityId: rows.collection, diff: {} }]);
  });
});
