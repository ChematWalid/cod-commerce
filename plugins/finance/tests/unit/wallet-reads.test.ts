import { FINANCE_ERROR_CODES as C, type TenantScope } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { WalletDeskPorts } from '../../application/wallets/wallet-desk-ports';
import { LedgerListService } from '../../application/wallets/ledger-list.service';
import { WalletViews } from '../../application/wallets/wallet-views.service';
import { LedgerGroupMissingError, LedgerWalletMissingError } from '../../domain/errors';
import type { LedgerFilter } from '../../domain/ports/ledger-reads.port';
import { totalsByCurrency } from '../../domain/wallets/totals';
import { CALLER, walletWorld } from '../fakes/wallet-world';

const { scope } = CALLER;

const withAWalletMadeAfterEachList = ({ ports, add }: ReturnType<typeof walletWorld>): WalletDeskPorts => {
  const all = async (tx: TenantScope) => {
    const listed = await ports.wallets.all(tx);
    const late = { walletId: add(), type: 'capital-add', amount: 5, currency: 'DZD', occurredAt: new Date(0) } as const;
    await ports.ledger.postToOpenWallet(tx, late);
    return listed;
  };
  return { ...ports, wallets: { ...ports.wallets, all } };
};

describe('the wallets as their reader may see them', () => {
  const world = walletWorld();
  const [safe, old] = [world.add({ name: 'Safe', currency: 'EUR' }), world.add({ archivedAt: new Date(0) })];
  const capital = { type: 'capital-add', walletId: safe, currency: 'EUR', occurredAt: new Date(0) } as const;
  const views = new WalletViews(world.ports);

  it('are names and currencies of open wallets without the balances, with the default made on first use', async () => {
    const seen = await views.all(scope, false);

    expect(seen).toEqual({
      wallets: [
        { id: safe, name: 'Safe', currency: 'EUR', isDefault: false },
        { id: expect.any(String) as string, name: null, currency: 'DZD', isDefault: true },
      ],
    });
  });

  it('hold balances, archived wallets and the capital of each currency for who sees balances', async () => {
    world.has(safe, 40);
    await world.ports.ledger.postToOpenWallet(scope, { ...capital, amount: 1_000 });
    await world.ports.ledger.postToOpenWallet(scope, { ...capital, type: 'capital-reduce', amount: -300 });

    const seen = await views.all(scope, true);

    expect(seen.wallets.map(({ id, balance, isArchived }) => [id, balance, isArchived])).toEqual([
      [safe, '740', false],
      [old, '0', true],
      [expect.any(String), '0', false],
    ]);
    expect(seen.capital).toEqual([{ currency: 'EUR', amount: '700' }]);
  });

  it('leave out a wallet made while they were read, rather than fail on its money', async () => {
    const busy = new WalletViews(withAWalletMadeAfterEachList(world));

    expect((await busy.all(scope, true)).wallets).toHaveLength(3);
  });

  it('show one wallet by the same rule', async () => {
    expect(await views.one(scope, safe, true)).toMatchObject({ id: safe, balance: '740' });
    expect(await views.one(scope, safe, false)).not.toHaveProperty('balance');
    await expect(views.one(scope, '1', false)).rejects.toMatchObject({ code: C.WALLET_NOT_FOUND });
  });
});

describe('the ledger list', () => {
  const world = walletWorld();
  const [dzd, second, eur] = [world.add(), world.add(), world.add({ currency: 'EUR' })];
  for (const [walletId, amount] of [
    [dzd, 100],
    [second, 50],
    [dzd, -30],
    [eur, 7],
  ] as const) {
    world.has(walletId, amount);
  }
  const page = (filter: LedgerFilter = {}, limit = 10) =>
    new LedgerListService(world.ports).page(scope, filter, { limit }, true);

  it('adds up each currency on its own, over the filters and not the page', async () => {
    const { rows, totals } = await page({}, 1);

    expect(rows).toHaveLength(1);
    expect(totals).toEqual([
      { currency: 'DZD', in: '150', out: '30', net: '120' },
      { currency: 'EUR', in: '7', out: '0', net: '7' },
    ]);
  });

  it('names the last row of a full page as the next position, and none on the last page', async () => {
    const [first, whole] = [await page({}, 2), await page({}, 4)];

    expect(first.next?.id).toBe(first.rows[1]?.id);
    expect([whole.rows.length, whole.next]).toEqual([4, null]);
  });

  it('counts no wallet made while it was read, rather than fail on its money', async () => {
    const busy = new LedgerListService(withAWalletMadeAfterEachList(world));

    const { totals } = await busy.page(scope, {}, { limit: 10 }, true);

    expect(totals[0]).toMatchObject({ currency: 'DZD', in: '150' });
  });

  it('never drops the money of a wallet it cannot name', () => {
    const flows = [{ walletId: dzd, in: 5n, out: 0n }];

    expect(() => totalsByCurrency(flows, [{ id: eur, currency: 'EUR' }])).toThrow(LedgerWalletMissingError);
  });

  it('refuses a wallet the business does not have, among others it has', async () => {
    await expect(page({ walletIds: [dzd, '1'] })).rejects.toMatchObject({ code: C.WALLET_NOT_FOUND });
  });

  it('tells when the purchase was booked that a row corrects, also from another page, and on no other row', async () => {
    const { ports, add } = walletWorld();
    const entry = { walletId: add(), currency: 'DZD' } as const;
    const [bought, corrected] = [new Date('2026-12-27T23:30:00Z'), new Date('2027-01-02T09:00:00Z')];
    const groupId = await ports.ledger.postToOpenWallet(scope, {
      ...entry,
      type: 'stock-purchase',
      amount: -4_000,
      occurredAt: bought,
    });
    await ports.ledger.postToOpenWallet(scope, { ...entry, type: 'undo', amount: 5, occurredAt: bought, groupId });
    const correction = { ...entry, type: 'stock-purchase-correction', amount: 3_600, occurredAt: corrected } as const;
    await ports.ledger.postToOpenWallet(scope, { ...correction, groupId });
    const told = async (limit: number) =>
      (await new LedgerListService(ports).page(scope, {}, { limit }, true)).rows.map((row) => row.correctsPurchaseOf);

    expect(await told(1)).toEqual([bought.toISOString()]);
    expect(await told(3)).toEqual([bought.toISOString(), undefined, undefined]);
  });

  it('fails on a correction whose purchase is not in the ledger, rather than show it correcting nothing', async () => {
    const { ports, add } = walletWorld();
    const correction = { type: 'stock-purchase-correction', amount: 3_600, currency: 'DZD', groupId: '1' } as const;
    await ports.ledger.postToOpenWallet(scope, { ...correction, walletId: add(), occurredAt: new Date(0) });

    const listed = new LedgerListService(ports).page(scope, {}, { limit: 10 }, true);

    await expect(listed).rejects.toBeInstanceOf(LedgerGroupMissingError);
  });
});
