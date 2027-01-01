import { FINANCE_ERROR_CODES as C, FINANCE_ROUTES as R, type PermissionKey } from '@cod/shared';
import type { BusinessFixture, StoreRestAnswer } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { financeApiKit } from './finance-api-kit';
import { BUY_PRICES, EVERY_KEY, refusalsKit } from './refusals-kit';
import { refundsKit } from './refunds-kit';

const kit = financeApiKit(958);
const { a, b, store, refunds, enter, cashSummary } = kit;
const { refusedWithoutAWrite, anonymously, without } = refusalsKit(kit);
const { dueWith } = refundsKit(kit);

const VIEW = 'finance.refunds.view';
const RECORD = 'finance.refunds.record';
const CORRECT = 'finance.refunds.correct';

interface Rows {
  readonly refund: string;
  readonly payment: string;
  readonly wallet: string;
}

interface Route {
  readonly name: string;
  readonly needs: readonly PermissionKey[];
  readonly call: (rows: Rows) => Promise<StoreRestAnswer>;
}

const payment = (walletId: string) => ({
  ...{ kind: 'payment', amount: 1, walletId, method: 'cash', occurredAt: '2026-01-15T10:00:00Z' },
});
const WRITES: readonly Route[] = [
  { name: 'pay a refund', needs: [RECORD, VIEW], call: ({ refund, wallet }) => enter(refund, payment(wallet)) },
  {
    name: 'correct a payment',
    needs: [CORRECT, VIEW],
    call: ({ refund, payment: correctsId }) =>
      enter(refund, { kind: 'correction', correctsId, amount: 1, note: 'typed twice' }),
  },
  {
    name: 'lower a refund',
    needs: [CORRECT, VIEW],
    call: ({ refund }) => enter(refund, { kind: 'amount', amount: 400, seen: 500, note: 'agreed' }),
  },
];
const ROUTES: readonly Route[] = [{ name: 'list refunds', needs: [VIEW], call: () => refunds() }, ...WRITES];
const MISSING_ONE = ROUTES.flatMap((route) => route.needs.map((missing) => ({ ...route, missing })));
const OTHER_KEY = WRITES.map((route) => ({ ...route, held: route.needs[0] === RECORD ? CORRECT : RECORD }) as const);
const UNKNOWN: Rows = {
  ...{ refund: '9007199254740881', payment: '9007199254740883', wallet: '9007199254740885' },
};

let rows: Rows;
let rowsOfB: Rows;

async function seeded(business: BusinessFixture): Promise<Rows> {
  await store().asOwner(business);
  const [refund, wallet] = [await dueWith(business, [{ kind: 'proposal', amount: 500 }]), await kit.made()];
  const paid = await enter(refund, { ...payment(wallet), amount: 50 });
  expect(paid.status, paid.text).toBe(201);
  return { refund, wallet, payment: (paid.body as { id: string }).id };
}

beforeAll(async () => {
  rows = await seeded(a());
  rowsOfB = await seeded(b());
});

describe('who may see, pay and correct refunds', () => {
  it.each(ROUTES)('$name: refuses a caller who is not signed in', async ({ call }) => {
    await anonymously();

    await refusedWithoutAWrite(() => call(rows), 403);
  });

  it.each(MISSING_ONE)('$name: refuses a member with every finance key but $missing', async ({ call, missing }) => {
    await without(missing);

    await refusedWithoutAWrite(() => call(rows), 403);
  });

  it.each(OTHER_KEY)('$name: is not opened by $held', async ({ call, held }) => {
    await store().signInAsMember(a(), [held, VIEW]);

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

  it('shows no carrier cash to whoever handles refunds', async () => {
    await store().signInAsMember(a(), [VIEW, RECORD, CORRECT]);

    await refusedWithoutAWrite(() => cashSummary(), 403);
  });

  it.each(WRITES)("$name: answers another business's refund as an unknown one", async ({ call }) => {
    await store().asOwner(a());

    const foreign = await refusedWithoutAWrite(() => call(rowsOfB), 404);
    const unknown = await call(UNKNOWN);

    expect(foreign.body).toMatchObject({ code: C.REFUND_NOT_FOUND });
    expect(foreign.body).toEqual(unknown.body);
  });

  it("pays out of no other business's wallet, and corrects none of its payments", async () => {
    await store().asOwner(a());
    const [pay, correct] = WRITES;

    const wallet = await refusedWithoutAWrite(
      async () => pay?.call({ ...rows, wallet: rowsOfB.wallet }) ?? never(),
      404,
    );
    const paid = await refusedWithoutAWrite(
      async () => correct?.call({ ...rows, payment: rowsOfB.payment }) ?? never(),
      404,
    );

    expect([wallet, paid].map(({ body }) => (body as { code: string }).code)).toEqual([
      ...[C.WALLET_NOT_FOUND, C.REFUND_PAYMENT_NOT_FOUND],
    ]);
  });

  it('lists the refunds of the own business only', async () => {
    await store().asOwner(b());

    const { body } = await refunds({ limit: '100' });

    expect((body as { rows: { id: string }[] }).rows.map(({ id }) => id)).toEqual([rowsOfB.refund]);
  });

  it('refuses a body that does not say it is JSON', async () => {
    await store().asOwner(a());

    const path = R.refundEntries.replace(':id', rows.refund);
    const answer = await store().restRaw('POST', path, new TextEncoder().encode('{}'), {
      'Content-Type': 'text/plain',
    });

    expect(answer.status).toBe(415);
  });

  it('tells who pays whether the wallet is overdrawn only when they see balances', async () => {
    await store().signInAsMember(a(), [RECORD, VIEW]);
    const blind = await enter(rows.refund, payment(rows.wallet));
    await store().signInAsMember(a(), [RECORD, VIEW, 'finance.wallets.view', BUY_PRICES]);
    const seeing = await enter(rows.refund, payment(rows.wallet));

    expect([blind, seeing].map(({ status }) => status)).toEqual([201, 201]);
    expect(blind.body).not.toHaveProperty('isOverdrawn');
    expect(seeing.body).toMatchObject({ isOverdrawn: true });
  });
});

const never = (): never => {
  throw new Error('the route is not in the list');
};
