import { CarrierNoAnswerError, CarrierRateLimitedError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  accountOf,
  CREATE,
  no,
  parcelOf,
  PRODUCT_CREATE,
  PRODUCT_LIST,
  productNumbered,
  type Reply,
  STORE,
  world,
  yes,
} from '../fixtures/fake-maystro';
import { packParcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';

const item = (variantId: string) => ({ variantId, label: `Article ${variantId}`, quantity: 1 });
const TWO = parcelOf({ items: [item('1'), item('2')] });
const WITHOUT_STORE = accountOf({ config: {} });

describe('the product of an order line', () => {
  it('is made once with the label of the item, and its id is used again by later dispatches', async () => {
    // Arrange
    const { site, create, productsMade } = world();

    // Act
    await create();
    const again = await create(parcelOf());

    // Assert
    expect(again).toEqual([yes]);
    expect(productsMade()).toHaveLength(1);
    const made = site.asked.find(({ url, method }) => method === 'POST' && url.pathname === '/api/stores/product/');
    expect(made?.body).toEqual({ store_id: STORE, logistical_description: 'Montre' });
    expect(site.asked.at(-1)?.body).toMatchObject({ products: [{ product_id: productNumbered(1) }] });
  });

  it('is made for each product of a pack, never for the pack', async () => {
    const { site, create, productsMade } = world();

    const answer = await create(packParcelOf());

    expect(answer).toEqual([yes]);
    expect(productsMade()).toHaveLength(2);
    expect(site.asked.at(-1)?.body).toMatchObject({
      products: [
        { product_id: productNumbered(1), quantity: 2, logistical_description: 'Cap' },
        { product_id: productNumbered(2), quantity: 4, logistical_description: 'Shirt' },
      ],
    });
  });

  it('is made again for another account, whose store does not know the first', async () => {
    // Arrange
    const { ids, create, createFor } = world();

    // Act
    await create();
    await createFor(accountOf({ accountId: '8' }));

    // Assert
    expect([...ids]).toEqual([
      ['7:1', productNumbered(1)],
      ['8:1', productNumbered(2)],
    ]);
  });

  it('takes the id another parcel stored first', async () => {
    // Arrange
    const { site, ids, create } = world();
    site.on(PRODUCT_CREATE, () => {
      ids.set('7:1', productNumbered(9));
      return { status: 201, json: { id: productNumbered(1) } };
    });

    // Act
    await create();

    // Assert
    expect(site.asked.at(-1)?.body).toMatchObject({ products: [{ product_id: productNumbered(9) }] });
  });

  it.each<[string, Reply]>([
    ['a 400', { status: 400, json: { store_id: ['synthetic'] } }],
    ['a 500', { status: 500 }],
    ['silence', { error: new CarrierNoAnswerError() }],
    ['a page', { status: 201, text: '<html></html>' }],
  ])('refuses the parcel on %s half way, and the next dispatch makes only what is missing', async (_name, fault) => {
    // Arrange
    const { site, create, orders, productsMade } = world();
    let made = 0;
    site.on(PRODUCT_CREATE, () => {
      made += 1;
      return made === 2 ? fault : { status: 201, json: { id: productNumbered(made) } };
    });

    // Act
    const stopped = await create(TWO);
    const sentBefore = orders().length;
    const resumed = await create(TWO);

    // Assert
    expect([stopped, sentBefore, resumed]).toEqual([[no('carrier-product-not-made')], 0, [yes]]);
    expect(productsMade()).toHaveLength(3);
    expect(site.asked.at(-1)?.body).toMatchObject({
      products: [{ product_id: productNumbered(1) }, { product_id: productNumbered(3) }],
    });
  });

  it('puts the parcel off, with what it made kept, when the products take too long', async () => {
    // Arrange
    const { site, clock, ids, create, orders } = world();
    site.on(PRODUCT_CREATE, () => {
      clock.ms += 16_000;
      return { status: 201, json: { id: productNumbered(1) } };
    });

    // Act and assert
    await expect(create(TWO)).rejects.toStrictEqual(new CarrierRateLimitedError(5));
    expect([ids.size, orders()]).toEqual([1, []]);
  });

  it('is refused for a store that is not served, before anything is made', async () => {
    // Arrange
    const { site, create } = world();

    // Act and assert
    expect(await create(parcelOf({ storeId: '4' }))).toEqual([no('carrier-product-not-made')]);
    expect(site.sent('POST')).toEqual([]);
  });
});

describe('the store a product is made in', () => {
  it("is the one of the account's first product when the form has none", async () => {
    // Arrange
    const { site, createFor } = world();
    const other = STORE.replaceAll('1', '5');
    site.on(PRODUCT_LIST, { json: { list: { count: 1, next: null, previous: null, results: [{ store: other }] } } });

    // Act
    const outcomes = await createFor(WITHOUT_STORE);

    // Assert
    expect(outcomes).toEqual([yes]);
    expect(site.asked.find(({ method }) => method === 'POST')?.body).toMatchObject({ store_id: other });
  });

  it('stops the parcel before anything is sent when neither names one', async () => {
    // Arrange
    const { site, createFor } = world();
    site.on(PRODUCT_LIST, { json: { list: { count: 0, next: null, previous: null, results: [] } } });

    // Act and assert
    expect(await createFor(WITHOUT_STORE)).toEqual([no('carrier-store-unknown')]);
    expect(site.sent('POST')).toEqual([]);
  });

  it('is not looked for once every product is known', async () => {
    // Arrange
    const { site, ids, createFor } = world();
    ids.set('7:1', productNumbered(1));

    // Act and assert
    expect(await createFor(WITHOUT_STORE)).toEqual([yes]);
    expect(site.sent('GET')).not.toContain('/api/stores/product');
    expect(site.sent('POST')).toEqual([CREATE.replace('POST ', '')]);
  });
});
