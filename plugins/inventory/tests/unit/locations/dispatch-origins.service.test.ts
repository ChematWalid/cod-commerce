import { beforeEach, describe, expect, it } from 'vitest';
import { DispatchOriginsService } from '../../../application/locations/dispatch-origins.service';
import { PlacedWorld } from '../../fakes/placed-world';
import { CALLER } from '../../fakes/stock-world';

const { scope, storeId } = CALLER;
const order = (quantity: number) => ({
  id: '900',
  storeId,
  items: [{ variantId: '42', productId: '1', label: 'Kaftan', quantity, components: [] }],
});
const packOrder = (quantity: number) => ({
  ...order(1),
  items: [
    {
      ...{ variantId: '77', productId: '2', label: 'Family pack', quantity: 1 },
      components: [{ variantId: '42', productId: '1', label: 'Kaftan', quantity }],
    },
  ],
});

describe('where an order can leave from', () => {
  let world: PlacedWorld;
  let service: DispatchOriginsService;
  let remembered: string | null;
  beforeEach(() => {
    world = new PlacedWorld();
    world.inStore(5);
    remembered = null;
    const all = () => Promise.resolve([...world.locationWorld.locations.values()]);
    service = new DispatchOriginsService({
      locations: { lock: all, ofStore: all },
      stock: world.stock,
      placed: world.placed,
      origins: { insert: () => Promise.resolve(), of: () => Promise.resolve(remembered) },
      found: {
        wentOut: () => Promise.resolve(),
        keepCounted: () => Promise.resolve([]),
        goneForGood: () => Promise.resolve(),
      },
      back: {
        countedSince: () => Promise.resolve([]),
        backOnShelf: () => Promise.resolve({ kind: 'settled', products: [] }),
      },
    });
  });

  it('is the named location, else the default as it is now', async () => {
    const depot = await world.depotWith(3);

    expect(await service.resolve(scope, [order(2)], depot)).toEqual(
      new Map([['900', { kind: 'from', originId: depot }]]),
    );
    expect(await service.resolve(scope, [order(2)], undefined)).toEqual(
      new Map([['900', { kind: 'from', originId: world.rest }]]),
    );
  });

  it('is not a location that lacks units, and says where they are', async () => {
    const depot = await world.depotWith(1);

    const found = await service.resolve(scope, [order(2)], depot);

    const unitsAt = [
      { item: 'Kaftan', location: 'My store', quantity: 4 },
      { item: 'Kaftan', location: 'Depot', quantity: 1 },
    ];
    expect(found).toEqual(new Map([['900', { kind: 'locationShort', unitsAt }]]));
  });

  it('asks a pack for the units of its products, and names the product the location lacks', async () => {
    const depot = await world.depotWith(1);

    const enough = await service.resolve(scope, [packOrder(1)], depot);
    const lacking = await service.resolve(scope, [packOrder(2)], depot);

    const unitsAt = [
      { item: 'Kaftan', location: 'My store', quantity: 4 },
      { item: 'Kaftan', location: 'Depot', quantity: 1 },
    ];
    expect(enough).toEqual(new Map([['900', { kind: 'from', originId: depot }]]));
    expect(lacking).toEqual(new Map([['900', { kind: 'locationShort', unitsAt }]]));
  });

  it('leaves an order the whole store is short for to the stock check', async () => {
    const depot = await world.depotWith(1);

    expect(await service.resolve(scope, [order(9)], depot)).toEqual(
      new Map([['900', { kind: 'from', originId: depot }]]),
    );
  });

  it.each([
    ['closed', { isOpen: false }],
    ['not shipping', { shipsFromHere: false }],
  ])('is no location that is %s', async (_case, change) => {
    const depot = await world.depotWith(0, change);

    expect(await service.resolve(scope, [order(1)], depot)).toBe('locationUnavailable');
    expect((await service.openAt(scope, [storeId])).get(storeId)).toEqual([
      { id: world.rest, name: 'My store', isDefault: true },
    ]);
  });

  it('is no location the store does not have', async () => {
    expect(await service.resolve(scope, [order(1)], '999')).toBe('unknownLocation');
  });

  it.each([
    ['open', true],
    ['closed since', false],
  ])('is, for a parcel remembered at a location that is %s, where its units were taken', async (_case, isOpen) => {
    const depot = await world.depotWith(0, { isOpen });
    remembered = depot;

    expect(await service.originOf(scope, { id: '5', storeId })).toBe(isOpen ? depot : world.rest);
  });

  it('is not known for a parcel nobody remembered', async () => {
    expect(await service.originOf(scope, { id: '5', storeId })).toBeNull();
  });

  it('says which closed location the units of a parcel could not go back to', async () => {
    const depot = await world.depotWith(2);
    world.sold(2, { places: [{ locationId: depot, units: 2 }] });
    const parcel = { storeId, fulfilmentId: '31' };
    expect(await service.reroutedOf(scope, parcel)).toBeNull();

    world.cancelled(2, { places: [{ locationId: world.rest, units: -2 }] });

    expect(await service.reroutedOf(scope, parcel)).toEqual({ closedLocation: 'Depot', location: 'My store' });
  });
});
