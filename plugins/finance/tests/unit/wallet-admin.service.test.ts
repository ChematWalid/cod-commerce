import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { WalletAdminService, type WalletChange } from '../../application/wallets/wallet-admin.service';
import { CALLER, newRequest, walletWorld } from '../fakes/wallet-world';

function admin() {
  const world = walletWorld();
  const service = new WalletAdminService(world.ports);
  const change = (id: string, wanted: WalletChange) => service.change(CALLER, id, wanted, newRequest());
  return { ...world, service, change };
}

describe('making a wallet', () => {
  it('makes one for the same request sent twice', async () => {
    const { service, walletOf, activity } = admin();
    const request = newRequest();
    const wanted = { name: 'Safe', currency: 'EUR' } as const;

    const first = await service.create(CALLER, wanted, request);
    const again = await service.create(CALLER, wanted, request);

    expect(again.id).toBe(first.id);
    expect(walletOf(first.id)).toMatchObject({ ...wanted, isDefault: false, archivedAt: null });
    expect(activity).toEqual([['wallet-created', first.id]]);
  });
});

describe('changing a wallet', () => {
  it('renames the default wallet like any other', async () => {
    const { add, change, walletOf, activity } = admin();
    const id = add({ name: null, isDefault: true });

    await change(id, { name: 'Drawer' });
    await change(id, { name: 'Drawer' });

    expect(walletOf(id)).toMatchObject({ name: 'Drawer', isDefault: true });
    expect(activity).toEqual([['wallet-renamed', id]]);
  });

  it('archives a wallet at balance 0 and brings it back, each told once', async () => {
    const { add, has, change, walletOf, activity } = admin();
    const id = add();
    has(id, 50);
    has(id, -50);

    await change(id, { archived: true });
    await change(id, { archived: true });
    expect(walletOf(id).archivedAt).toBeInstanceOf(Date);
    await change(id, { archived: false });

    expect(walletOf(id).archivedAt).toBeNull();
    expect(activity).toEqual([
      ['wallet-archived', id],
      ['wallet-restored', id],
    ]);
  });

  it('refuses to archive the default wallet, one in use, and one below or above 0', async () => {
    const { add, has, used, change, walletOf } = admin();
    const [byDefault, inUse, above, below] = [add({ isDefault: true }), add(), add(), add()];
    used.add(inUse);
    has(above, 1);
    has(below, -1);

    for (const [id, code] of [
      [byDefault, C.WALLET_IS_DEFAULT],
      [inUse, C.WALLET_IN_USE],
      [above, C.WALLET_NOT_EMPTY],
      [below, C.WALLET_NOT_EMPTY],
    ] as const) {
      await expect(change(id, { archived: true })).rejects.toMatchObject({ code });
      expect(walletOf(id).archivedAt).toBeNull();
    }
  });
});
