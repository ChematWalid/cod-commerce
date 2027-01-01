import { FINANCE_ERROR_CODES as C, FINANCE_ROUTES as R, type PermissionKey } from '@cod/shared';
import type { BusinessFixture, StoreRestAnswer } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { ChargesRepository } from '../../infrastructure/charges/charges.repository';
import { financeApiKit } from './finance-api-kit';
import { BUY_PRICES, EVERY_KEY, refusalsKit } from './refusals-kit';

const kit = financeApiKit(949);
const { a, b, store, charges, payCharges, correctFee, undoPayment, settings, changeSettings } = kit;
const { refusedWithoutAWrite, anonymously, without } = refusalsKit(kit);

interface Rows {
  readonly carrier: string;
  readonly fee: string;
  readonly payment: string;
  readonly wallet: string;
}

interface Route {
  readonly name: string;
  readonly needs: readonly PermissionKey[];
  readonly call: (rows: Rows) => Promise<StoreRestAnswer>;
}

const VIEW = 'finance.carrier-cash.view';
const WRITES_OF_CHARGES: readonly Route[] = [
  {
    name: 'pay charges',
    needs: ['finance.carrier-charges.pay', VIEW],
    call: ({ carrier, wallet }) => payCharges(carrier, { walletId: wallet, amount: 1 }),
  },
  {
    name: 'correct a fee',
    needs: ['finance.carrier-balance.correct', VIEW],
    call: ({ carrier, fee }) => correctFee(carrier, fee, { amount: 190, note: 'their bill' }),
  },
  {
    name: 'undo a payment',
    needs: ['finance.collections.undo', VIEW],
    call: ({ carrier, payment }) => undoPayment(carrier, payment, { note: 'not paid' }),
  },
];
const NAMING_ROUTES: readonly Route[] = [
  { name: 'list charges', needs: [VIEW], call: ({ carrier }) => charges(carrier) },
  ...WRITES_OF_CHARGES,
];
const WRITES: readonly Route[] = [
  ...WRITES_OF_CHARGES,
  {
    name: 'change the return fee',
    needs: ['finance.settings.edit', VIEW],
    call: () => changeSettings({ returnFee: 180 }),
  },
];
const ROUTES: readonly Route[] = [
  ...NAMING_ROUTES,
  ...WRITES.slice(WRITES_OF_CHARGES.length),
  { name: 'read the return fee', needs: [VIEW], call: () => settings() },
];
const MISSING_ONE = ROUTES.flatMap((route) => route.needs.map((missing) => ({ ...route, missing })));
const WRITE_KEYS = [...WRITES.map(({ needs: [own] }) => own), 'finance.collections.record'] as const;
const OTHERS_KEYS = WRITES.flatMap(({ needs: [own], ...route }) =>
  WRITE_KEYS.filter((key) => key !== undefined && key !== own).map((held) => ({ ...route, held })),
);
const UNKNOWN: Rows = {
  ...{ carrier: '9007199254740881', fee: '9007199254740883' },
  ...{ payment: '9007199254740885', wallet: '9007199254740887' },
};

let rows: Rows;
let rowsOfB: Rows;

async function seeded(business: BusinessFixture): Promise<Rows> {
  await store().asOwner(business);
  const { businessId } = business;
  const [carrier, wallet] = [await kit.makeCarrier(businessId), await kit.made()];
  const charge = { carrierAccountId: carrier, kind: 'return-fee', amount: 200, occurredAt: new Date() } as const;
  const fee = await kit.inTransaction(businessId, (tx) => kit.app().get(ChargesRepository).append(tx, charge));
  const paid = await payCharges(carrier, { walletId: wallet, amount: 50 });
  expect(paid.status, paid.text).toBe(201);
  return { carrier, fee, wallet, payment: (paid.body as { id: string }).id };
}

beforeAll(async () => {
  rows = await seeded(a());
  rowsOfB = await seeded(b());
});

describe('who may use a route of carrier charges', () => {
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

  it.each(NAMING_ROUTES)("$name: answers another business's carrier as an unknown one", async ({ call }) => {
    await store().asOwner(a());

    const foreign = await refusedWithoutAWrite(() => call(rowsOfB), 404);
    const unknown = await call(UNKNOWN);

    expect(foreign.body).toMatchObject({ code: C.CARRIER_NOT_FOUND });
    expect(foreign.body).toEqual(unknown.body);
  });

  it.each<[string, Partial<Rows>, string]>([
    ['pay charges', { wallet: 'theirs' }, C.WALLET_NOT_FOUND],
    ['correct a fee', { fee: 'theirs' }, C.CHARGE_NOT_FOUND],
    ['undo a payment', { payment: 'theirs' }, C.CHARGE_NOT_FOUND],
  ])("%s: refuses another business's row on an own carrier", async (name, named, code) => {
    await store().asOwner(a());
    const theirs = Object.fromEntries(Object.keys(named).map((field) => [field, rowsOfB[field as keyof Rows]]));
    const route = WRITES_OF_CHARGES.find((candidate) => candidate.name === name);

    const answer = await refusedWithoutAWrite(
      () => route?.call({ ...rows, ...theirs }) ?? Promise.reject(new Error(`no route ${name}`)),
      404,
    );

    expect(answer.body).toMatchObject({ code });
  });

  it.each([
    ['POST', R.chargePayments],
    ['POST', R.chargeCorrection],
    ['POST', R.chargeUndo],
    ['PUT', R.settings],
  ] as const)('%s %s refuses a body that does not say it is JSON', async (method, route) => {
    await store().asOwner(a());

    const path = route.replace(':agentId', rows.carrier).replace(':entryId', rows.fee);
    const answer = await store().restRaw(method, path, new TextEncoder().encode('{}'), {
      'Content-Type': 'text/plain',
    });

    expect(answer.status).toBe(415);
  });

  it('tells who pays whether the wallet is overdrawn only when they see balances', async () => {
    const pays = ['finance.carrier-charges.pay', VIEW] as const;
    await store().signInAsMember(a(), pays);
    const blind = await payCharges(rows.carrier, { walletId: rows.wallet, amount: 1 });
    await store().signInAsMember(a(), [...pays, 'finance.wallets.view', BUY_PRICES]);
    const seeing = await payCharges(rows.carrier, { walletId: rows.wallet, amount: 1 });

    expect([blind, seeing].map(({ status }) => status)).toEqual([201, 201]);
    expect(blind.body).not.toHaveProperty('isOverdrawn');
    expect(seeing.body).toMatchObject({ isOverdrawn: true });
  });
});
