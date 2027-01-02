import { describe, expect, it } from 'vitest';
import { HeldCashService } from '../../application/collections/held-cash.service';
import { RecordCollectionService } from '../../application/collections/record-collection.service';
import { MoneyMapService } from '../../application/outlook/money-map.service';
import { WalletViews } from '../../application/wallets/wallet-views.service';
import { OWNER } from '../fakes/collection-desk';
import { collectionWorld } from '../fakes/collection-world';
import { CALLER, newRequest } from '../fakes/wallet-world';

const { scope } = CALLER;
const EVERYTHING = { seesCarrierCash: true, seesBuyPrices: true, seesBalances: true };

function merchant() {
  const world = collectionWorld();
  const { ports, wallets } = world;
  const carrier = world.addCarrier();
  world.deliver(carrier, 7_000);
  world.owes(carrier, 200);
  world.road.push(3_000, 1_500);
  const map = new MoneyMapService({
    carriers: new HeldCashService(ports),
    cash: ports.cash,
    stock: { inStock: () => Promise.resolve({ value: 4_000n, unitsWithoutPrice: 3 }) },
    wallets: new WalletViews(wallets.ports),
  });
  const view = (sight = {}) => map.view(scope, { ...EVERYTHING, ...sight }, new Date());
  return { ...world, carrier, view };
}

describe('your money right now', () => {
  it('adds what the carriers owe, what is on the road and what is in stock into working money', async () => {
    const { view } = merchant();

    expect(await view()).toMatchObject({
      ...{ atCarriers: '6800', onTheRoad: '4500', inStock: '4000', unitsWithoutPrice: 3 },
      ...{ workingMoney: '15300', lastCollection: null },
    });
  });

  it('is lowered by a carrier you owe', async () => {
    const { view, addCarrier, owes } = merchant();
    owes(addCarrier(), 1_000);

    expect(await view()).toMatchObject({ atCarriers: '5800', workingMoney: '14300' });
  });

  it('shows the wallets with their balances, outside working money', async () => {
    const { view, wallets } = merchant();
    const id = wallets.add();
    wallets.has(id, 9_000);

    const { wallets: shown, workingMoney } = await view();

    expect(shown?.find((wallet) => wallet.id === id)).toMatchObject({ balance: '9000' });
    expect(workingMoney).toBe('15300');
  });

  it('tells the newest collection of all the carriers', async () => {
    const { view, ports, carrier, addCarrier, deliver, keyOf, saved } = merchant();
    const other = addCarrier();
    deliver(other, 2_000);
    const record = (carrierAccountId: string) =>
      new RecordCollectionService(ports).record(
        OWNER,
        { carrierAccountId, walletId: null, heldKey: keyOf(carrierAccountId), note: 'agreed' },
        newRequest(),
      );
    const { id: newer } = await record(carrier);
    const { id: older } = await record(other);
    const first = saved.get(older);
    if (first === undefined) throw new Error('nothing was collected');
    saved.set(older, { ...first, occurredAt: new Date('2026-12-01T10:00:00Z') });

    expect(await view()).toMatchObject({ lastCollection: { id: newer } });
  });

  it.each([
    [{ seesBuyPrices: false, seesBalances: false }, ['atCarriers', 'lastCollection', 'onTheRoad']],
    [{ seesCarrierCash: false, seesBalances: false }, ['inStock', 'unitsWithoutPrice']],
    [{ seesCarrierCash: false }, ['inStock', 'unitsWithoutPrice', 'wallets']],
    [
      { seesBalances: false },
      ['atCarriers', 'inStock', 'lastCollection', 'onTheRoad', 'unitsWithoutPrice', 'workingMoney'],
    ],
  ])('leaves out what its reader may not see: %j', async (sight, fields) => {
    const { view } = merchant();

    expect(Object.keys(await view(sight)).sort()).toEqual(fields);
  });
});
