import { CarrierAuthError, CarrierNoAnswerError, CarrierRateLimitedError, CarrierUnavailableError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  accountOf,
  COMMUNES,
  CREATE,
  DESK_PRICE,
  MADE,
  no,
  ORDER,
  parcelOf,
  PRODUCT_CREATE,
  productNumbered,
  type Reply,
  STORE,
  TOKEN,
  world,
  yes,
} from '../fixtures/fake-maystro';

describe('createParcels', () => {
  it('sends the order once, to the orders host, and answers its number and id', async () => {
    // Arrange
    const { site, create, orders } = world();

    // Act
    const outcomes = await create();

    // Assert
    expect(outcomes).toEqual([yes]);
    expect(orders()).toHaveLength(1);
    const sent = site.asked.at(-1);
    expect(sent?.url.host).toBe('b.maystro-delivery.com');
    expect(sent?.headers['Authorization']).toBe(`Token ${TOKEN}`);
    expect(sent?.body).toMatchObject({
      ...{ wilaya: 16, commune: 31, product_price: 4500, delivery_type: 1, source: 4, external_order_id: '9001' },
      products: [{ product_id: productNumbered(1), quantity: 2, logistical_description: 'Montre' }],
    });
  });

  it('takes an order number written as a number', async () => {
    // Arrange
    const { site, create } = world();
    site.on(CREATE, { status: 201, json: { id: ORDER, display_id: 217543 } });

    // Act and assert
    expect(await create()).toEqual([{ ...yes, trackingNumber: '217543' }]);
  });

  it.each([{}, { display_id: null }, { display_id: '' }])('takes a yes that holds only the id: %o', async (rest) => {
    // Arrange
    const { site, create } = world();
    site.on(CREATE, { status: 201, json: { id: ORDER, ...rest } });

    // Act and assert
    expect(await create()).toEqual([{ ...yes, trackingNumber: ORDER }]);
  });

  it("refuses on a 400 with our own code, never the carrier's words", async () => {
    // Arrange
    const { site, create } = world();
    site.on(CREATE, {
      status: 400,
      json: { customer_phone: [`${TOKEN} Synthetic Buyer 0555000001`], status_code: 400 },
    });

    // Act and assert
    expect(await create()).toEqual([no('carrier-refused')]);
  });

  it.each<[string, Reply]>([
    ['403', { status: 403 }],
    ['409', { status: 409 }],
    ['500', { status: 500 }],
    ['an HTML page', { status: 201, text: '<html></html>' }],
    ['a yes without an id', { status: 201, json: { display_id: '217543' } }],
    ['a 200 that is not the documented 201', { ...MADE, status: 200 }],
    ['a timeout', { error: new CarrierNoAnswerError() }],
  ])('throws on %s, so the parcel counts as possibly created', async (_name, reply) => {
    // Arrange
    const { site, create, orders } = world();
    site.on(CREATE, reply);

    // Act
    const error: unknown = await create().catch((thrown: unknown) => thrown);

    // Assert
    expect(error instanceof CarrierNoAnswerError || error instanceof CarrierUnavailableError).toBe(true);
    expect(`${String(error)} ${JSON.stringify(error)}`).not.toMatch(/synthetic|0555/i);
    expect(orders()).toHaveLength(1);
  });

  it.each<[string, Reply, Error]>([
    ['401', { status: 401 }, new CarrierAuthError()],
    ['429', { status: 429, headers: { 'retry-after': '9' } }, new CarrierRateLimitedError(9)],
  ])('says with %s that nothing was made', async (_name, reply, expected) => {
    // Arrange
    const { site, create } = world();
    site.on(CREATE, reply);

    // Act and assert
    await expect(create()).rejects.toStrictEqual(expected);
  });

  it('keeps the number of a parcel that was made when a later one fails, and leaves the rest open', async () => {
    // Arrange
    const { site, create, orders } = world();
    site.on(CREATE, ({ body }) =>
      (body as { external_order_id: string }).external_order_id === '9001' ? MADE : { status: 401 },
    );

    // Act
    const outcomes = await create(parcelOf(), parcelOf({ reference: '9002' }), parcelOf({ reference: '9003' }));

    // Assert
    expect(outcomes).toEqual([yes]);
    expect(orders()).toHaveLength(2);
  });
});

describe('what stops a parcel before its order is sent', () => {
  it.each<[string, Reply]>([
    [COMMUNES, { status: 500 }],
    [DESK_PRICE, { error: new CarrierNoAnswerError() }],
  ])('sends nothing and says so when %s fails, so the parcel is tried again (issue 716)', async (route, reply) => {
    // Arrange
    const { site, create } = world();
    site.on(route, reply);

    // Act and assert
    const asked = create(parcelOf({ deliveryType: 'desk' }));
    await expect(asked).rejects.toMatchObject({ code: 'carriers.unavailable', notSent: true });
    expect(site.sent('POST')).toEqual([]);
  });

  it('never says so of a call whose first parcel is out', async () => {
    // Arrange: the carrier goes down after the first order
    const { site, create, orders } = world();
    site.on(DESK_PRICE, { status: 500 });

    // Act
    const outcomes = await create(parcelOf(), parcelOf({ reference: '9002', deliveryType: 'desk' }));

    // Assert
    expect(outcomes).toEqual([yes]);
    expect(orders()).toHaveLength(1);
  });

  it.each<[string, Reply]>([
    [DESK_PRICE, { status: 403 }],
    [DESK_PRICE, { error: new TypeError('synthetic') }],
  ])('refuses the parcel when %s gives something no later try would mend', async (route, reply) => {
    // Arrange
    const { site, create } = world();
    site.on(route, reply);

    // Act and assert
    expect(await create(parcelOf({ deliveryType: 'desk' }))).toEqual([no('places-unreadable')]);
    expect(site.sent('POST')).toEqual([]);
  });

  it('refuses a commune the carrier does not list, with the reason the merchant knows', async () => {
    // Arrange
    const { site, create } = world();
    site.on(COMMUNES, { json: [] });

    // Act and assert
    expect(await create()).toEqual([no(null, 'townUnavailable')]);
    expect(site.sent('POST')).toEqual([]);
  });

  it.each([COMMUNES, PRODUCT_CREATE])('throws on a 401 of %s, for the whole account', async (route) => {
    // Arrange
    const { site, create, orders } = world();
    site.on(route, { status: 401 });

    // Act and assert
    await expect(create()).rejects.toBeInstanceOf(CarrierAuthError);
    expect(orders()).toEqual([]);
  });

  it('sends nothing at all once the flag is off', async () => {
    // Arrange
    const { site, create } = world({ isOpen: false });

    // Act and assert
    expect(await create()).toEqual([no('carrier-not-open')]);
    expect(site.asked).toEqual([]);
  });

  it('refuses a parcel over the weight the carrier takes before any request, and takes the maximum itself', async () => {
    // Arrange
    const { site, create } = world();

    // Act and assert
    expect(await create(parcelOf({ weightGrams: 10_001 }))).toEqual([no('weight-over-maximum')]);
    expect(site.asked).toEqual([]);
    expect(await create(parcelOf({ weightGrams: 10_000 }))).toEqual([yes]);
    expect(await create(parcelOf({ weightGrams: null }))).toEqual([yes]);
  });

  it.each([COMMUNES, PRODUCT_CREATE])(
    'sends no order when %s took so long that its answer could be lost',
    async (slow) => {
      // Arrange
      const { site, clock, create, orders } = world();
      const answer = site.routes.get(slow);
      site.on(slow, (asked) => {
        clock.ms += 16_000;
        return typeof answer === 'function' ? answer(asked) : (answer ?? {});
      });

      // Act
      const first: unknown = await create().catch((error: unknown) => error);
      site.on(slow, answer ?? {});
      const next = await create();

      // Assert
      expect(first).toStrictEqual(new CarrierRateLimitedError(5));
      expect(next).toEqual([yes]);
      expect(orders()).toHaveLength(1);
    },
  );

  it('sends no second order during a pause the orders host asked for, and says so', async () => {
    // Arrange
    const { site, create, orders } = world();
    site.on(CREATE, { status: 429, headers: { 'retry-after': '60' } });
    await create().catch(() => undefined);

    // Act and assert
    await expect(create()).rejects.toMatchObject({ retryAfterSeconds: 60, notSent: true });
    expect(orders()).toHaveLength(1);
  });

  it('sends each account its own login only', async () => {
    // Arrange
    const { site, createFor } = world();
    const other = accountOf({ accountId: '8', credentials: { apiToken: 'token-b' }, config: { storeId: STORE } });

    // Act
    await createFor(accountOf());
    const first = site.asked.splice(0);
    await createFor(other);

    // Assert
    const logins = [first, site.asked].map((asked) => [
      ...new Set(asked.map(({ headers }) => headers['Authorization'])),
    ]);
    expect(logins).toEqual([[`Token ${TOKEN}`], ['Token token-b']]);
    expect(site.asked).toHaveLength(first.length);
  });
});
