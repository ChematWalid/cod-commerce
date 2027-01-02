import { FINANCE_ERROR_CODES as C, FINANCE_ROUTES as R, type PermissionKey } from '@cod/shared';
import type { BusinessFixture, StoreRestAnswer } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { lostParcelsKit, PAID_DAY } from './compensations-kit';
import { financeApiKit } from './finance-api-kit';
import { BUY_PRICES, EVERY_KEY, refusalsKit } from './refusals-kit';

const kit = financeApiKit(966);
const { a, b, store, compensations, enterCompensation, made, makeCarrier } = kit;
const { refusedWithoutAWrite, anonymously, without } = refusalsKit(kit);
const { compensationWith } = lostParcelsKit(kit);

const VIEW = 'finance.carrier-cash.view';
const RECORD = 'finance.compensations.record';
const CORRECT = 'finance.compensations.correct';

interface Rows {
  readonly lost: string;
  readonly notLost: string;
  readonly payment: string;
  readonly wallet: string;
}

interface Route {
  readonly name: string;
  readonly needs: readonly PermissionKey[];
  readonly call: (rows: Rows) => Promise<StoreRestAnswer>;
}

const payment = (walletId: string) => ({ kind: 'payment', amount: 1, walletId, method: 'cash', occurredAt: PAID_DAY });
const givenBack = (walletId: string | null) => ({ kind: 'given-back', amount: 1, walletId, occurredAt: PAID_DAY });
const amount = (typed: number) => ({ kind: 'amount', amount: typed, seen: 4_000, note: 'agreed' });
const WRITES: readonly Route[] = [
  { name: 'receive', needs: [RECORD, VIEW], call: ({ lost, wallet }) => enterCompensation(lost, payment(wallet)) },
  {
    name: 'give back out of a wallet',
    needs: [RECORD, VIEW],
    call: ({ notLost, wallet }) => enterCompensation(notLost, givenBack(wallet)),
  },
  {
    name: 'give back from the next payout',
    needs: [RECORD, VIEW],
    call: ({ notLost }) => enterCompensation(notLost, givenBack(null)),
  },
  { name: 'raise what is expected', needs: [RECORD, VIEW], call: ({ lost }) => enterCompensation(lost, amount(4_500)) },
  {
    name: 'lower what is expected',
    needs: [CORRECT, VIEW],
    call: ({ lost }) => enterCompensation(lost, amount(3_500)),
  },
  { name: 'expect nothing', needs: [CORRECT, VIEW], call: ({ lost }) => enterCompensation(lost, amount(0)) },
  {
    name: 'keep',
    needs: [CORRECT, VIEW],
    call: ({ notLost }) => enterCompensation(notLost, { kind: 'kept', amount: 1, note: 'agreed' }),
  },
  {
    name: 'correct an entry',
    needs: [CORRECT, VIEW],
    call: ({ notLost, payment: correctsId }) =>
      enterCompensation(notLost, { kind: 'correction', correctsId, amount: 1, note: 'typed wrong' }),
  },
];
const ROUTES: readonly Route[] = [{ name: 'list', needs: [VIEW], call: () => compensations() }, ...WRITES];
const MISSING_ONE = ROUTES.flatMap((route) => route.needs.map((missing) => ({ ...route, missing })));
const OTHER_KEY = WRITES.map((route) => ({ ...route, held: route.needs[0] === RECORD ? CORRECT : RECORD }) as const);
const UNKNOWN: Rows = {
  ...{ lost: '9007199254740881', notLost: '9007199254740881', payment: '9007199254740883', wallet: '9007199254740885' },
};

let rows: Rows;
let rowsOfB: Rows;

async function seeded(business: BusinessFixture): Promise<Rows> {
  await store().asOwner(business);
  const [carrier, wallet] = [await makeCarrier(business.businessId), await made()];
  const lost = await compensationWith(business, carrier, [{ kind: 'amount', amount: 4_000 }]);
  const notLost = await compensationWith(business, carrier, [{ kind: 'reversed', amount: null }]);
  const received = await enterCompensation(notLost, { ...payment(wallet), amount: 50 });
  expect(received.status, received.text).toBe(201);
  return { lost, notLost, wallet, payment: (received.body as { id: string }).id };
}

beforeAll(async () => {
  rows = await seeded(a());
  rowsOfB = await seeded(b());
});

describe('who may see, receive and answer compensations', () => {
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

  it.each(WRITES)("$name: answers another business's compensation as an unknown one", async ({ call }) => {
    await store().asOwner(a());

    const foreign = await refusedWithoutAWrite(() => call(rowsOfB), 404);
    const unknown = await call(UNKNOWN);

    expect(foreign.body).toMatchObject({ code: C.COMPENSATION_NOT_FOUND });
    expect(foreign.body).toEqual(unknown.body);
  });

  it("moves no other business's wallet, and corrects none of its payments", async () => {
    await store().asOwner(a());

    const refused = [
      await refusedWithoutAWrite(() => enterCompensation(rows.lost, payment(rowsOfB.wallet)), 404),
      await refusedWithoutAWrite(() => enterCompensation(rows.notLost, givenBack(rowsOfB.wallet)), 404),
      await refusedWithoutAWrite(
        () =>
          enterCompensation(rows.notLost, {
            ...{ kind: 'correction', correctsId: rowsOfB.payment, amount: 1, note: 'typed wrong' },
          }),
        404,
      ),
    ];

    expect(refused.map(({ body }) => (body as { code: string }).code)).toEqual([
      ...[C.WALLET_NOT_FOUND, C.WALLET_NOT_FOUND, C.COMPENSATION_ENTRY_NOT_FOUND],
    ]);
  });

  it('lists the compensations of the own business only', async () => {
    await store().asOwner(b());

    const { body } = await compensations({ limit: '100' });

    expect((body as { rows: { id: string }[] }).rows.map(({ id }) => id)).toEqual([rowsOfB.lost]);
  });

  it("finds nothing by another business's parcel", async () => {
    await store().asOwner(a());
    const [theirs] = await kit.sql<{ parcelId: string }>(
      'SELECT "parcelId"::text AS "parcelId" FROM finance_due WHERE id = $1',
      [rowsOfB.lost],
    );

    const { status, body } = await compensations({ parcelId: theirs?.parcelId ?? '' });

    expect([status, body]).toEqual([200, { rows: [], nextCursor: null, total: '0', members: {} }]);
  });

  it('refuses a body that does not say it is JSON', async () => {
    await store().asOwner(a());

    const path = R.compensationEntries.replace(':id', rows.lost);
    const answer = await store().restRaw('POST', path, new TextEncoder().encode('{}'), {
      'Content-Type': 'text/plain',
    });

    expect(answer.status).toBe(415);
  });

  it('tells whether a corrected payment overdrew the wallet only to who sees balances', async () => {
    const own = await seeded(a());
    const spent = await kit.record({ kind: 'spend', walletId: own.wallet, amount: 50 });
    expect(spent.status, spent.text).toBe(201);
    const correct = () =>
      enterCompensation(own.notLost, {
        ...{ kind: 'correction', correctsId: own.payment, amount: 1, note: 'typed wrong' },
      });
    await store().signInAsMember(a(), [CORRECT, VIEW]);
    const blind = await correct();
    await store().signInAsMember(a(), [CORRECT, VIEW, 'finance.wallets.view', BUY_PRICES]);
    const seeing = await correct();

    expect([blind, seeing].map(({ status }) => status)).toEqual([201, 201]);
    expect(blind.body).not.toHaveProperty('isOverdrawn');
    expect(seeing.body).toMatchObject({ isOverdrawn: true });
  });

  it('tells whether the wallet is overdrawn only to who sees balances', async () => {
    const wallet = await seeded(a()).then((own) => own.wallet);
    await store().signInAsMember(a(), [RECORD, VIEW]);
    const blind = await enterCompensation(rows.lost, payment(wallet));
    await store().signInAsMember(a(), [RECORD, VIEW, 'finance.wallets.view', BUY_PRICES]);
    const seeing = await enterCompensation(rows.lost, payment(wallet));

    expect([blind, seeing].map(({ status }) => status)).toEqual([201, 201]);
    expect(blind.body).not.toHaveProperty('isOverdrawn');
    expect(seeing.body).toMatchObject({ isOverdrawn: false });
  });
});
