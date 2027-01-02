import { FINANCE_AMOUNT_MAX, FINANCE_ERROR_CODES as C, type MovementKind } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { MoveMoneyService } from '../../application/wallets/move-money.service';
import { OverdraftCheck } from '../../application/wallets/overdraft-check.service';
import { RecordMovementService } from '../../application/wallets/record-movement.service';
import { SetBalanceService } from '../../application/wallets/set-balance.service';
import { WalletAdminService } from '../../application/wallets/wallet-admin.service';
import { BUSINESS, CALLER, newRequest, walletWorld } from '../fakes/wallet-world';

describe('recording money', () => {
  it.each<[MovementKind, number]>([
    ['add-cash', 700],
    ['spend', -700],
    ['capital-add', 700],
    ['capital-reduce', -700],
  ])('%s posts %i, in the currency of the wallet, by the member who did it', async (kind, amount) => {
    const world = walletWorld();
    const walletId = world.add({ currency: 'EUR' });

    const movement = { kind, walletId, amount: 700, note: 'why' };
    const { id } = await new RecordMovementService(world.ports).record(CALLER, movement, newRequest());

    expect(world.entries).toMatchObject([
      { id, walletId, type: kind, amount, currency: 'EUR', actorId: 3, note: 'why' },
    ]);
    expect(world.activity).toEqual([[kind, id]]);
  });

  it('answers the first entry to the same request again, and posts and tells of nothing', async () => {
    const world = walletWorld();
    const service = new RecordMovementService(world.ports);
    const movement = { kind: 'spend', walletId: world.add(), amount: 5 } as const;
    const request = newRequest();

    const first = await service.record(CALLER, movement, request);
    const again = await service.record(CALLER, movement, request);

    expect([first.isNew, again]).toEqual([true, { id: first.id, isNew: false }]);
    expect([world.entries, world.activity].map(({ length }) => length)).toEqual([1, 1]);
  });

  it('answers the first entry again after its wallet was archived', async () => {
    const world = walletWorld();
    const service = new RecordMovementService(world.ports);
    const walletId = world.add();
    const movement = { kind: 'spend', walletId, amount: 5 } as const;
    const request = newRequest();
    const first = await service.record(CALLER, movement, request);
    world.has(walletId, 5);
    await new WalletAdminService(world.ports).change(CALLER, walletId, { archived: true }, newRequest());

    const again = await service.record(CALLER, movement, request);

    expect(world.walletOf(walletId).archivedAt).not.toBeNull();
    expect(again).toEqual({ id: first.id, isNew: false });
  });

  it("refuses the key of another request, and a wallet the business doesn't have", async () => {
    const world = walletWorld();
    const service = new RecordMovementService(world.ports);
    const movement = { kind: 'spend', walletId: world.add(), amount: 5 } as const;
    const request = newRequest();
    await service.record(CALLER, movement, request);

    await expect(service.record(CALLER, movement, { ...request, bodyHash: 'another' })).rejects.toMatchObject({
      code: C.IDEMPOTENCY_KEY_REUSED,
    });
    await expect(service.record(CALLER, { ...movement, walletId: '1' }, newRequest())).rejects.toMatchObject({
      code: C.WALLET_NOT_FOUND,
    });
    expect(world.entries).toHaveLength(1);
  });
});

describe('moving money', () => {
  it('writes two entries of one group that add up to 0, after locking both wallets at once', async () => {
    const world = walletWorld();
    const [from, to] = [world.add(), world.add()];

    const transfer = { fromWalletId: from, toWalletId: to, amount: 300 };
    const { id } = await new MoveMoneyService(world.ports).move(CALLER, transfer, newRequest());

    expect(world.entries).toMatchObject([
      { walletId: from, type: 'transfer-out', amount: -300, groupId: id },
      { walletId: to, type: 'transfer-in', amount: 300, groupId: id },
    ]);
    expect(world.locks).toEqual([[[from, to], 'share']]);
    expect(world.activity).toEqual([['transfer', id]]);
  });

  it('refuses one wallet twice, two currencies and an unknown wallet, and writes no entry', async () => {
    const world = walletWorld();
    const [dzd, eur] = [world.add(), world.add({ currency: 'EUR' })];
    const move = (toWalletId: string) =>
      new MoveMoneyService(world.ports).move(CALLER, { fromWalletId: dzd, toWalletId, amount: 1 }, newRequest());

    await expect(move(dzd)).rejects.toMatchObject({ code: C.SAME_WALLET });
    await expect(move(eur)).rejects.toMatchObject({ code: C.CURRENCY_MISMATCH });
    await expect(move('1')).rejects.toMatchObject({ code: C.WALLET_NOT_FOUND });
    expect(world.entries).toEqual([]);
  });
});

describe('recording what a wallet really holds', () => {
  it('posts the difference under the exclusive lock, and nothing when it is right already', async () => {
    const world = walletWorld();
    const walletId = world.add();
    world.has(walletId, 9_500);
    const service = new SetBalanceService(world.ports);
    const count = { walletId, actual: 12_000, seen: '9500', note: 'counted' };

    const first = await service.set(CALLER, count, newRequest());
    const again = await service.set(CALLER, { ...count, seen: '12000' }, newRequest());

    expect(world.entries.slice(1)).toMatchObject([{ id: first?.id, type: 'balance-correction', amount: 2_500 }]);
    expect(again).toBeNull();
    expect(world.locks).toEqual([
      [[walletId], 'update'],
      [[walletId], 'update'],
    ]);
    expect(world.activity).toEqual([['balance-correction', first?.id]]);
  });

  it('posts nothing when the balance is not the one staff saw, and tells the balance of now', async () => {
    const world = walletWorld();
    const walletId = world.add();
    world.has(walletId, 8_000);
    const count = { walletId, actual: 9_500, seen: '10000', note: 'counted' };

    await expect(new SetBalanceService(world.ports).set(CALLER, count, newRequest())).rejects.toMatchObject({
      ...{ code: C.BALANCE_CHANGED, details: { wallet: { id: walletId, balance: '8000' } } },
    });

    expect(world.balanceOf(walletId)).toBe(8_000n);
  });

  it('corrects by more than one typed amount may be', async () => {
    const world = walletWorld();
    const walletId = world.add();
    world.has(walletId, -FINANCE_AMOUNT_MAX);

    const count = { walletId, actual: FINANCE_AMOUNT_MAX, seen: String(-FINANCE_AMOUNT_MAX), note: 'counted' };
    await new SetBalanceService(world.ports).set(CALLER, count, newRequest());

    expect(world.balanceOf(walletId)).toBe(BigInt(FINANCE_AMOUNT_MAX));
  });

  it('brings an overdrawn wallet to 0', async () => {
    const world = walletWorld();
    const walletId = world.add();
    world.has(walletId, -40);

    await new SetBalanceService(world.ports).set(
      CALLER,
      { walletId, actual: 0, seen: '-40', note: 'empty' },
      newRequest(),
    );

    expect(world.balanceOf(walletId)).toBe(0n);
  });
});

describe('the overdraft check', () => {
  it('tells of a wallet below 0 once per operation, with ids alone', async () => {
    const world = walletWorld();
    const walletId = world.add();
    const check = new OverdraftCheck(world.ports);
    const id = world.has(walletId, -1);

    expect(await check.afterCommit(CALLER.scope, walletId, { id, isNew: true })).toBe(true);
    expect(await check.afterCommit(CALLER.scope, walletId, { id, isNew: false })).toBe(true);

    expect(world.overdrawn).toEqual([{ businessId: BUSINESS, walletId, operationId: id }]);
  });

  it('says nothing of a wallet at 0', async () => {
    const world = walletWorld();
    const [walletId, operation] = [world.add(), { id: '1', isNew: true }];

    expect(await new OverdraftCheck(world.ports).afterCommit(CALLER.scope, walletId, operation)).toBe(false);
    expect(world.overdrawn).toEqual([]);
  });
});
