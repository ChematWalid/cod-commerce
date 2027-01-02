import { CarrierAuthError, CarrierNoAnswerError, CarrierRateLimitedError, CarrierUnavailableError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { answers, CREATE, FIND, made, no, refusal, row, world, yes } from '../fixtures/adapter-world';
import { accountOf, listed, type Reply } from '../fixtures/fake-yalidine';
import { parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';
import { wilaya } from '../fixtures/places';

describe('the adapter', () => {
  it('is experimental, and says how long a create may still land', () => {
    // Act
    const { adapter } = world();

    // Assert
    expect(adapter).toMatchObject({
      system: 'yalidine',
      experimental: true,
      capabilities: { idempotentReference: false, undispatch: true, lateCreateSeconds: 900 },
    });
  });
});

describe('validateCredentials', () => {
  it('accepts a login the carrier answers, though the list has more', async () => {
    // Arrange
    const { carrier, adapter } = world();
    carrier.on('GET /v1/wilayas/', { json: { has_more: true, total_data: 58, data: [wilaya(1, 'Adrar')] } });

    // Act and assert
    await expect(adapter.validateCredentials(accountOf(), carrier.call)).resolves.toBeUndefined();
  });

  it('refuses a login on 401, and leaves it unchecked on 403', async () => {
    // Arrange
    const { carrier, adapter, signals } = world();
    const check = (status: number) => {
      carrier.on('GET /v1/wilayas/', { status });
      return adapter.validateCredentials(accountOf(), carrier.call);
    };

    // Act and assert
    await expect(check(401)).rejects.toBeInstanceOf(CarrierAuthError);
    await expect(check(403)).rejects.toBeInstanceOf(CarrierNoAnswerError);
    expect(signals.seen).toEqual(['check answer_unreadable']);
  });
});

describe('createParcels', () => {
  it("sends the parcel once, with the carrier's names, and answers its number", async () => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, answers({ '9001': made }));

    // Act
    const outcomes = await create();

    // Assert
    expect(outcomes).toEqual([yes]);
    expect(carrier.sent('POST')).toEqual(['/v1/parcels/']);
    expect(carrier.asked.at(-1)?.body).toMatchObject([
      { order_id: '9001', from_wilaya_name: 'Alger', to_commune_name: 'Bab Ezzouar', price: 4500, freeshipping: true },
    ]);
  });

  it('sends an exchange that collects nothing', async () => {
    // Arrange
    const { adapter, carrier, create } = world();
    carrier.on(CREATE, answers({ '9001': made }));
    const exchangeOf = { reference: '8000', trackingNumber: 'yal-0', carrierParcelId: null };

    // Act
    const outcomes = await create(
      parcelOf({ exchangeOf, exchangeGoods: [{ label: 'Montre', quantity: 1 }], collect: 0, goodsValue: 4500 }),
    );

    // Assert
    expect(adapter.capabilities.supportsExchange).toBe(true);
    expect(outcomes).toEqual([yes]);
    expect(carrier.asked.at(-1)?.body).toMatchObject([
      { has_exchange: true, product_to_collect: 'Montre x1', price: 0, declared_value: 4500 },
    ]);
  });

  it('keeps one outcome per parcel of a mixed batch, in one request', async () => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, answers({ '9001': made, '9002': { success: false }, '9003': { success: true } }));
    const { recipient } = parcelOf();

    // Act
    const outcomes = await create(
      parcelOf(),
      parcelOf({ reference: '9002' }),
      parcelOf({ reference: '9003' }),
      parcelOf({ reference: '9004', recipient: { ...recipient, communeOns: 601 } }),
    );

    // Assert: 9003 is left out, since its yes names no parcel
    const seen = outcomes.map(({ reference, kind }) => [reference, kind]).sort();
    expect(seen).toEqual([
      ['9001', 'accepted'],
      ['9002', 'rejected'],
      ['9004', 'rejected'],
    ]);
    expect(carrier.sent('POST')).toHaveLength(1);
  });

  it.each<[string, Reply]>([
    ['400', { status: 400 }],
    ['403', { status: 403 }],
    ['500', { status: 500 }],
    ['an HTML page', { text: '<html></html>' }],
    ['a list', { json: [made] }],
    ['a timeout', { error: new CarrierNoAnswerError() }],
  ])('throws on %s, so the parcel counts as possibly created', async (_name, reply) => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, reply);

    // Act
    const error: unknown = await create().catch((thrown: unknown) => thrown);

    // Assert
    expect(error instanceof CarrierNoAnswerError || error instanceof CarrierUnavailableError).toBe(true);
    expect(carrier.sent('POST')).toHaveLength(1);
  });

  it.each<[string, Reply, Error]>([
    ['401', { status: 401 }, new CarrierAuthError()],
    ['429', { status: 429, headers: { 'retry-after': '9' } }, new CarrierRateLimitedError(9)],
  ])('says with %s that nothing was made', async (_name, reply, expected) => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, reply);

    // Act and assert
    await expect(create()).rejects.toStrictEqual(expected);
  });

  it('leaves out a parcel the answer does not name, and reports it', async () => {
    // Arrange
    const { carrier, create, signals } = world();
    carrier.on(CREATE, answers({}));

    // Act and assert
    expect(await create()).toEqual([]);
    expect(signals.seen).toEqual(['create answer_unreadable']);
  });
});

describe('a create the carrier refused', () => {
  it.each<[string, Reply, unknown[]]>([
    ['the parcel is there: accepted, as one it had', listed([row()]), [{ ...yes, alreadyExisted: true }]],
    ['it is there, cancelled: refused', listed([row({ last_status: 'Annulé' })]), [no('parcel-cancelled')]],
    ['there is certainly none: refused', listed([]), [no('carrier-refused')]],
    ['the lookup has no answer: left out', { status: 500 }, []],
    ['the lookup is rate limited: left out', { status: 429 }, []],
    ['the lookup refuses the login: left out', { status: 401 }, []],
    ['the lookup answers another parcel: left out', listed([row({ order_id: '1' })]), []],
    ['the lookup breaks on our side: left out', { error: new TypeError('synthetic') }, []],
  ])('is looked up once, and when %s', async (_name, found, expected) => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, answers({ '9001': refusal })).on(FIND, found);

    // Act
    const outcomes = await create();

    // Assert
    expect(outcomes).toEqual(expected);
    expect(carrier.sent('GET').filter((path) => path.startsWith('/v1/parcels/'))).toEqual([
      '/v1/parcels/?order_id=9001',
    ]);
    expect(carrier.sent('POST')).toHaveLength(1);
  });

  it('is left out when the refusal names a parcel the lookup does not find', async () => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, answers({ '9001': { ...refusal, tracking: 'yal-1' } }));

    // Act and assert
    expect(await create()).toEqual([]);
  });
});
