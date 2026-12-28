import { randomUUID } from 'node:crypto';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { FINANCE_ERROR_CODES as C, FINANCE_ROUTES as R, PERMISSION_CATALOG, type PermissionKey } from '@cod/shared';
import type { BusinessFixture, StoreRestAnswer } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { financeApiKit } from './finance-api-kit';

const kit = financeApiKit(944, { plugin: RbacPlugin, activityLog: ACTIVITY_LOG_SCHEMA });
const { wallets, create, update, setBalance, record, move, ledger, a, b, store } = kit;

const BUY_PRICES = 'inventory.buy-prices';
const EVERY_KEY = PERMISSION_CATALOG.map(({ key }) => key).filter(
  (key) => key.startsWith('finance.') || key === BUY_PRICES,
);
const NAMING_A_WALLET: readonly PermissionKey[] = [
  'finance.collections.record',
  'finance.carrier-charges.pay',
  'finance.entries.record',
  'finance.transfers.record',
  'finance.wallets.view',
  'finance.wallets.manage',
  'finance.wallets.correct',
  'finance.refunds.record',
  'finance.compensations.record',
];

interface Rows {
  readonly full: string;
  readonly empty: string;
}

interface Route {
  readonly name: string;
  readonly needs: readonly PermissionKey[];
  readonly call: (rows: Rows) => Promise<StoreRestAnswer>;
}

const SIGHT = ['finance.wallets.view', BUY_PRICES] as const;
const NAMING_ROUTES: readonly Route[] = [
  { name: 'rename', needs: ['finance.wallets.manage'], call: ({ full }) => update(full, { name: 'Taken over' }) },
  {
    name: 'archive',
    needs: ['finance.wallets.manage', ...SIGHT],
    call: ({ empty }) => update(empty, { archived: true }),
  },
  {
    name: 'bring back',
    needs: ['finance.wallets.manage', ...SIGHT],
    call: ({ empty }) => update(empty, { archived: false }),
  },
  ...(['add-cash', 'spend'] as const).map((kind): Route => ({
    name: kind,
    needs: ['finance.entries.record'],
    call: ({ full }) => record({ kind, walletId: full, amount: 1 }),
  })),
  ...(['capital-add', 'capital-reduce'] as const).map((kind): Route => ({
    name: kind,
    needs: ['finance.wallets.correct'],
    call: ({ full }) => record({ kind, walletId: full, amount: 1 }),
  })),
  {
    name: 'transfer',
    needs: ['finance.transfers.record'],
    call: ({ full, empty }) => move({ fromWalletId: full, toWalletId: empty, amount: 1 }),
  },
  {
    name: 'set a balance',
    needs: ['finance.wallets.correct', ...SIGHT],
    call: ({ full }) => setBalance(full, { actual: 3, note: 'counted' }),
  },
  { name: 'list entries', needs: SIGHT, call: ({ full }) => ledger({ walletIds: full }) },
];
const ROUTES: readonly Route[] = [
  ...NAMING_ROUTES,
  {
    name: 'create',
    needs: ['finance.wallets.manage'],
    call: () => create({ name: 'Another', currency: 'DZD' }),
  },
];
const MISSING_ONE = ROUTES.flatMap((route) => route.needs.map((missing) => ({ ...route, missing })));

let rows: Rows;
let rowsOfB: Rows;

const seeded = async (business: BusinessFixture): Promise<Rows> => {
  await store().asOwner(business);
  await wallets();
  return { full: await kit.holding(1_000), empty: await kit.made() };
};
const refusedWithoutAWrite = async (call: () => Promise<StoreRestAnswer>, status: number): Promise<StoreRestAnswer> => {
  const before = [await kit.writtenIn(a()), await kit.writtenIn(b())];
  const answer = await call();
  expect(answer.status, answer.text).toBe(status);
  expect([await kit.writtenIn(a()), await kit.writtenIn(b())]).toEqual(before);
  return answer;
};
const anonymously = async (): Promise<void> => {
  await store().client.asAnonymousUser();
  store().client.setChannelToken(a().stores[0].channelToken);
};

beforeAll(async () => {
  rows = await seeded(a());
  rowsOfB = await seeded(b());
});

describe('who may use a wallet route', () => {
  it.each(ROUTES)('$name: refuses a caller who is not signed in', async ({ call }) => {
    await anonymously();

    await refusedWithoutAWrite(() => call(rows), 403);
  });

  it.each(MISSING_ONE)('$name: refuses a member with every finance key but $missing', async ({ call, missing }) => {
    await store().signInAsMember(
      a(),
      EVERY_KEY.filter((key) => key !== missing),
    );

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

  it.each(NAMING_ROUTES)("$name: answers another business's wallet as an unknown one", async ({ call }) => {
    await store().asOwner(a());

    const foreign = await refusedWithoutAWrite(() => call(rowsOfB), 404);
    const unknown = await call({ full: '9007199254740881', empty: '9007199254740883' });

    expect(foreign.body).toMatchObject({ code: C.WALLET_NOT_FOUND });
    expect(foreign.body).toEqual(unknown.body);
  });

  it.each([
    ['POST', R.wallets],
    ['PATCH', R.wallet],
    ['POST', R.balance],
    ['POST', R.movements],
    ['POST', R.transfers],
  ] as const)('%s %s refuses a body that does not say it is JSON', async (method, route) => {
    await store().asOwner(a());

    const plain = new TextEncoder().encode('{}');
    const path = route.replace(':id', rows.full);
    const answer = await store().restRaw(method, path, plain, { 'Content-Type': 'text/plain' });

    expect(answer.status).toBe(415);
  });

  it('refuses a repeated request from a member who may not make it', async () => {
    await store().asOwner(a());
    const body = { kind: 'add-cash', walletId: rows.full, amount: 4, idempotencyKey: randomUUID() };
    expect((await record(body)).status).toBe(201);
    await store().signInAsMember(a(), ['finance.wallets.correct']);

    await refusedWithoutAWrite(() => record(body), 403);
  });
});

describe('the list of wallets', () => {
  it.each(NAMING_A_WALLET)('gives names and currencies, and nothing more, to a member with only %s', async (key) => {
    await store().signInAsMember(a(), [key]);

    const answer = await wallets();

    expect(answer.status, answer.text).toBe(200);
    expect(answer.text).toContain(rows.full);
    expect(answer.text).not.toMatch(/balance|capital|isArchived/);
    expect(answer.text).not.toContain(rowsOfB.full);
  });

  it('gives no balance to a member who sees buy prices but not wallets', async () => {
    await store().signInAsMember(a(), ['finance.entries.record', BUY_PRICES]);

    expect((await wallets()).text).not.toMatch(/balance|capital/);
  });

  it('gives balances and capital to a member with both keys', async () => {
    await store().signInAsMember(a(), SIGHT);

    expect((await wallets()).text).toMatch(/"balance":.*"capital":/);
  });

  it('refuses a caller who is not signed in, one without any key that names a wallet, and one of a single store', async () => {
    await anonymously();
    await refusedWithoutAWrite(wallets, 403);
    await store().signInAsMember(
      a(),
      EVERY_KEY.filter((key) => !NAMING_A_WALLET.includes(key)),
    );
    await refusedWithoutAWrite(wallets, 403);
    await store().signInAsMember(a(), EVERY_KEY, [a().stores[0]]);
    await refusedWithoutAWrite(wallets, 403);
  });
});

describe('what a write answers', () => {
  it('to a member who only manages wallets is a name, with no balance and no archived mark', async () => {
    await store().signInAsMember(a(), ['finance.wallets.manage']);

    const answers = [await create({ name: 'Till', currency: 'DZD' }), await update(rows.full, { name: 'Main safe' })];

    expect(answers.map(({ status }) => status)).toEqual([201, 200]);
    for (const { body } of answers) {
      expect(Object.keys(body as object).sort()).toEqual(['currency', 'id', 'isDefault', 'name']);
    }
  });

  it.each([
    ['no sight of balances', [], false],
    ['wallets but no buy prices', ['finance.wallets.view'], false],
    ['buy prices but no wallets', [BUY_PRICES], false],
    ['both', SIGHT, true],
  ] as const)('to a member with %s', async (_case, sight, saysOverdrawn) => {
    await store().signInAsMember(a(), ['finance.entries.record', 'finance.transfers.record', ...sight]);

    const answers = [
      await record({ kind: 'spend', walletId: rows.full, amount: 1 }),
      await move({ fromWalletId: rows.full, toWalletId: rows.empty, amount: 1 }),
    ];

    for (const { status, text } of answers) {
      expect(status, text).toBe(201);
      expect(text.includes('isOverdrawn')).toBe(saysOverdrawn);
    }
  });
});
