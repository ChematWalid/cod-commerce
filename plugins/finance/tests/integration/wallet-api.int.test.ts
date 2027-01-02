import { randomUUID } from 'node:crypto';
import { FINANCE_ERROR_CODES as C, type LedgerPageView, type PostedView, type WalletsView } from '@cod/shared';
import type { StoreRestAnswer } from '@cod/testing';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { WALLET_USES, type WalletUses } from '../../domain/ports/wallet-uses.port';
import { financeApiKit } from './finance-api-kit';

const kit = financeApiKit(943);
const { wallets, create, update, setBalance, record, move, ledger, made, holding, listed, entriesOf, sql } = kit;

const refusalOf = ({ status, body }: StoreRestAnswer) => [status, (body as { code?: string }).code];
const posted = ({ body }: StoreRestAnswer) => body as PostedView;

beforeAll(async () => {
  await kit.store().asOwner(kit.a());
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('money in and out of one wallet', () => {
  it('saves a spend past the balance and says the wallet is overdrawn', async () => {
    const walletId = await holding(100);

    const within = await record({ kind: 'spend', walletId, amount: 100 });
    const past = await record({ kind: 'spend', walletId, amount: 1, note: 'tape' });

    expect([within, past].map((answer) => posted(answer).isOverdrawn)).toEqual([false, true]);
    expect((await entriesOf(walletId)).at(-1)).toMatchObject({ id: posted(past).id, amount: '-1', note: 'tape' });
    expect((await listed(walletId))?.balance).toBe('-1');
  });

  it('writes one entry for one idempotency key sent twice, and refuses it with another body', async () => {
    const walletId = await made();
    const body = { kind: 'add-cash', walletId, amount: 10, idempotencyKey: randomUUID() };

    const [first, again] = [await record(body), await record(body)];
    const other = await record({ ...body, amount: 11 });

    expect([again.status, again.body]).toEqual([first.status, first.body]);
    expect(refusalOf(other)).toEqual([422, C.IDEMPOTENCY_KEY_REUSED]);
    expect(await entriesOf(walletId)).toHaveLength(1);
  });

  it.each([0, -5, 1.5, '10', Number.MAX_SAFE_INTEGER + 1])('refuses the amount %j', async (amount) => {
    const walletId = await made();

    expect(refusalOf(await record({ kind: 'spend', walletId, amount }))).toEqual([422, C.INVALID_INPUT]);
    expect(await entriesOf(walletId)).toEqual([]);
  });

  it('shows the capital of each currency beside the wallets', async () => {
    const walletId = await made({ currency: 'EUR' });
    await record({ kind: 'capital-add', walletId, amount: 900 });
    await record({ kind: 'capital-reduce', walletId, amount: 200 });

    expect(((await wallets()).body as WalletsView).capital).toEqual([{ currency: 'EUR', amount: '700' }]);
  });
});

describe('money between two wallets', () => {
  it('writes two entries of one group that add up to 0', async () => {
    const [from, to] = [await holding(500), await made()];

    const { id, isOverdrawn } = posted(await move({ fromWalletId: from, toWalletId: to, amount: 300 }));

    const pair = [(await entriesOf(from)).at(-1), (await entriesOf(to)).at(-1)];
    expect(pair).toMatchObject([
      { type: 'transfer-out', amount: '-300', groupId: id },
      { type: 'transfer-in', amount: '300', groupId: id },
    ]);
    expect(isOverdrawn).toBe(false);
  });

  it('refuses two currencies and one wallet twice, and writes no entry', async () => {
    const [dzd, eur] = [await made(), await made({ currency: 'EUR' })];

    const mixed = await move({ fromWalletId: dzd, toWalletId: eur, amount: 1 });
    const same = await move({ fromWalletId: dzd, toWalletId: dzd, amount: 1 });

    expect([mixed, same].map(refusalOf)).toEqual([
      [422, C.CURRENCY_MISMATCH],
      [422, C.SAME_WALLET],
    ]);
    expect([await entriesOf(dzd), await entriesOf(eur)]).toEqual([[], []]);
  });
});

describe('what a wallet really holds', () => {
  it('posts the difference as a correction, and nothing the second time', async () => {
    const walletId = await holding(9_500);

    const first = await setBalance(walletId, { actual: 12_000, seen: '9500', note: 'counted' });
    const again = await setBalance(walletId, { actual: 12_000, seen: '12000', note: 'counted' });

    expect([first.status, again.status, again.body]).toEqual([200, 200, { id: null }]);
    expect((await entriesOf(walletId)).slice(1)).toMatchObject([
      { id: posted(first).id, type: 'balance-correction', amount: '2500' },
    ]);
  });
});

describe('a count made before money moved (issue 881)', () => {
  it('is refused with the new balance and writes nothing, then is taken once that balance was seen', async () => {
    const walletId = await holding(10_000);
    await record({ kind: 'spend', walletId, amount: 2_000 });
    const before = await entriesOf(walletId);

    const refused = await setBalance(walletId, { actual: 9_500, seen: '10000', note: 'counted' });

    expect(refusalOf(refused)).toEqual([409, C.BALANCE_CHANGED]);
    expect(refused.body).toMatchObject({ wallet: { id: walletId, balance: '8000' } });
    expect(await entriesOf(walletId)).toEqual(before);
    expect((await setBalance(walletId, { actual: 7_500, seen: '8000', note: 'counted again' })).status).toBe(200);
    expect((await entriesOf(walletId)).at(-1)).toMatchObject({ type: 'balance-correction', amount: '-500' });
  });

  it('answers a repeat of a saved count as before, whatever the balance is now', async () => {
    const walletId = await holding(1_000);
    const count = { idempotencyKey: randomUUID(), actual: 900, seen: '1000', note: 'counted' };
    const first = await setBalance(walletId, count);

    const repeated = await setBalance(walletId, count);

    expect([repeated.status, repeated.body]).toEqual([200, first.body]);
    expect(await entriesOf(walletId)).toHaveLength(2);
  });

  it('finds no wallet of another business, and tells nothing of its balance', async () => {
    const { b, a, store } = kit;
    const theirs = await holding(4_321);
    await store().asOwner(b());

    const refused = await setBalance(theirs, { actual: 1, seen: '0', note: 'counted' });
    await store().asOwner(a());

    expect(refusalOf(refused)).toEqual([404, C.WALLET_NOT_FOUND]);
    expect(refused.text).not.toContain('4321');
  });
});

describe('archiving a wallet', () => {
  it('needs balance 0, takes no entry after it, and can be undone', async () => {
    const walletId = await holding(5);
    expect(refusalOf(await update(walletId, { archived: true }))).toEqual([409, C.WALLET_NOT_EMPTY]);
    await record({ kind: 'spend', walletId, amount: 5 });

    expect((await update(walletId, { archived: true })).body).toMatchObject({ isArchived: true, balance: '0' });
    expect(refusalOf(await record({ kind: 'add-cash', walletId, amount: 1 }))).toEqual([409, C.WALLET_ARCHIVED]);
    expect((await update(walletId, { archived: false })).body).toMatchObject({ isArchived: false });
    expect((await record({ kind: 'add-cash', walletId, amount: 1 })).status).toBe(201);
  });

  it('keeps its name from a member who only records entries', async () => {
    const walletId = await made({ name: 'Hidden drawer' });
    expect((await update(walletId, { archived: true })).status).toBe(200);
    await kit.store().signInAsMember(kit.a(), ['finance.entries.record']);

    const refused = await record({ kind: 'add-cash', walletId, amount: 1 });
    await kit.store().asOwner(kit.a());

    expect(refused.body).toMatchObject({ statusCode: 409, code: C.WALLET_ARCHIVED, wallet: { id: walletId } });
    expect(refused.text).not.toContain('Hidden drawer');
  });

  it('is refused while something still counts on the wallet', async () => {
    const walletId = await made();
    vi.spyOn(kit.app().get<WalletUses>(WALLET_USES), 'isInUse').mockResolvedValue(true);

    expect(refusalOf(await update(walletId, { archived: true }))).toEqual([409, C.WALLET_IN_USE]);
    expect(await listed(walletId)).toMatchObject({ isArchived: false });
  });

  it('is refused for the default wallet, which can be renamed', async () => {
    const main = ((await wallets()).body as WalletsView).wallets.find(({ isDefault }) => isDefault);

    expect(main?.name).toBeNull();
    expect(refusalOf(await update(main?.id ?? '', { archived: true }))).toEqual([409, C.WALLET_IS_DEFAULT]);
    expect((await update(main?.id ?? '', { name: 'Drawer' })).body).toMatchObject({ isDefault: true, name: 'Drawer' });
  });
});

describe('the ledger over HTTP', () => {
  it('pages through a wallet with its cursor, the totals staying those of the filters', async () => {
    const walletId = await holding(10);
    for (const amount of [20, 30]) await record({ kind: 'add-cash', walletId, amount });

    const first = (await ledger({ walletIds: walletId, limit: '2' })).body as LedgerPageView;
    const last = (await ledger({ walletIds: walletId, limit: '2', cursor: first.nextCursor ?? '' }))
      .body as LedgerPageView;

    expect([first, last].map(({ rows }) => rows.map(({ amount }) => amount))).toEqual([[30, 20], [10]]);
    expect(last.nextCursor).toBeNull();
    expect(last.totals).toEqual(first.totals);
    expect(first.totals).toEqual([{ currency: 'DZD', in: '60', out: '0', net: '60' }]);
  });

  it('refuses a cursor it did not make', async () => {
    expect(refusalOf(await ledger({ cursor: 'WyJ4Il0' }))).toEqual([422, C.INVALID_INPUT]);
  });
});

describe('the activity log of the wallets', () => {
  it('names who did what to which entry, without an amount, a name or a note', async () => {
    const { b, store } = kit;
    await store().asOwner(b());
    const { id } = (await create({ name: 'Hidden name', currency: 'DZD' })).body as { id: string };
    const other = await made();
    const added = await record({ kind: 'add-cash', walletId: id, amount: 77_777, note: 'Hidden note' });
    const moved = await move({ fromWalletId: id, toWalletId: other, amount: 77_777 });
    const corrected = await setBalance(id, { actual: 77_777, seen: '0', note: 'Hidden note' });
    await setBalance(id, { actual: 77_777, seen: '77777', note: 'Hidden note' });

    const rows = await sql<Record<string, unknown>>(
      `SELECT action, "entityType", "entityId", summary, diff, "storeId", "actorAdministratorId" IS NOT NULL AS "hasActor"
         FROM activity_log WHERE "businessId" = $1 AND "entityType" LIKE 'wallet%' ORDER BY id`,
      [b().businessId],
    );

    expect(rows.map((row) => [row['action'], row['entityType'], row['entityId']])).toEqual([
      ['finance.wallet.created', 'wallet', id],
      ['finance.wallet.created', 'wallet', other],
      ['finance.cash.added', 'wallet-entry', posted(added).id],
      ['finance.cash.moved', 'wallet-transfer', posted(moved).id],
      ['finance.wallet.balance-corrected', 'wallet-entry', posted(corrected).id],
    ]);
    for (const row of rows) expect(row).toMatchObject({ diff: {}, storeId: null, hasActor: true });
    expect(JSON.stringify(rows.map(({ summary, diff }) => [summary, diff]))).not.toMatch(/77777|Hidden/);
  });
});
