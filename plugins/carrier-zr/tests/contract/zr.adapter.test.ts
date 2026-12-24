import { CarrierAuthError, CarrierNoAnswerError, CarrierRateLimitedError, CarrierUnavailableError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';
import { bulk, CREATE, DUPLICATE, failed, FIND, made, no, row, world, yes } from '../fixtures/adapter-world';
import { accountOf, bodiesOf, guid, listed, problem, type Reply } from '../fixtures/fake-zr';
import { READY_ID, RECEIVED_ID, SEARCH_TERRITORIES } from '../fixtures/places';

describe('the adapter', () => {
  it('is experimental, prints no label of the carrier, and says what a kilogram measures', () => {
    // Act
    const { adapter } = world();

    // Assert
    expect(adapter).toMatchObject({
      ...{ system: 'zr-express', experimental: true },
      capabilities: { ownLabel: false, volumetric: true, volumetricCm3PerKg: 5000, lateCreateSeconds: 900 },
    });
    expect('getLabels' in adapter).toBe(false);
  });
});

describe('validateCredentials', () => {
  it('sends the key and the id, and accepts a login the carrier answers, though the list has more', async () => {
    // Arrange
    const { carrier, adapter } = world();
    carrier.on(SEARCH_TERRITORIES, listed([{}], { totalCount: 1585, hasNext: true }));

    // Act and assert
    await expect(adapter.validateCredentials(accountOf(), carrier.call)).resolves.toBeUndefined();
    expect(carrier.asked[0]?.headers).toMatchObject({ 'X-Api-Key': 'synthetic-key', 'X-Tenant': 'synthetic-tenant' });
  });

  it('refuses a login on 401, and leaves it unchecked on 403, which the docs call a missing right', async () => {
    // Arrange
    const { carrier, adapter, signals } = world();
    const check = (status: number) => {
      carrier.on(SEARCH_TERRITORIES, { status });
      return adapter.validateCredentials(accountOf(), carrier.call);
    };

    // Act and assert
    await expect(check(401)).rejects.toBeInstanceOf(CarrierAuthError);
    await expect(check(403)).rejects.toBeInstanceOf(CarrierNoAnswerError);
    expect(signals.seen).toEqual(['check answer_unreadable']);
  });
});

describe('createParcels', () => {
  it("sends the parcel once, with the carrier's ids, and answers its number", async () => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, bulk([made()]));

    // Act
    const outcomes = await create();

    // Assert
    expect(outcomes).toEqual([yes]);
    expect(bodiesOf(carrier, 'POST', '/v1/parcels/bulk')).toMatchObject([
      {
        parcels: [
          {
            ...{ externalId: '9001', amount: 4500, stateId: RECEIVED_ID },
            deliveryAddress: { cityTerritoryId: guid(16), districtTerritoryId: guid(1630) },
          },
        ],
      },
    ]);
  });

  it('makes a parcel ready at once for an account that validates by itself', async () => {
    // Arrange
    const { adapter, carrier } = world();
    carrier.on(CREATE, bulk([made()]));

    // Act
    const outcomes = await adapter.createParcels(accountOf({ autoValidate: true }), [parcelOf()], carrier.call);

    // Assert
    expect(outcomes).toEqual([{ ...yes, awaitingValidation: false }]);
    expect(carrier.asked.at(-1)?.body).toMatchObject({ parcels: [{ stateId: READY_ID }] });
  });

  it('keeps one outcome per parcel of a partial answer, in one request', async () => {
    // Arrange
    const { carrier, create, signals } = world();
    const refused = failed('ParcelErrors.DeliveryPriceNotFound', '9002');
    carrier.on(CREATE, bulk([made()], [refused, failed('DatabaseError', '9003')], 207));
    const { recipient } = parcelOf();

    // Act
    const outcomes = await create(
      parcelOf(),
      parcelOf({ reference: '9002' }),
      parcelOf({ reference: '9003' }),
      parcelOf({ reference: '9004', recipient: { ...recipient, communeOns: 601 } }),
    );

    // Assert: 9003 is left out, since a database error may come after the parcel was made
    expect(outcomes).toEqual([
      { ...no(null, 'townUnavailable'), reference: '9004' },
      yes,
      { ...no('no-delivery-price'), reference: '9002' },
    ]);
    expect(signals.seen).toEqual(['create answer_unreadable']);
    expect(bodiesOf(carrier, 'POST', '/v1/parcels/bulk')).toHaveLength(1);
  });

  it.each<[string, Reply]>([
    ['every parcel was refused', bulk([], [failed('General.Validation')], 400)],
    ['the request itself was refused', problem(400)],
  ])('refuses the parcel when %s', async (_name, reply) => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, reply);

    // Act and assert
    expect(await create()).toEqual([no('carrier-refused')]);
  });

  it.each<[string, Reply]>([
    ['403', problem(403)],
    ['an unknown code for the whole request', problem(409, 'Something.New')],
    ['a database error for the whole request', problem(400, 'DatabaseError')],
    ['a 400 that is not its own', { status: 400, text: '<html></html>' }],
    ['500', { status: 500 }],
    ['an HTML page', { text: '<html></html>' }],
    ['a list', { json: [made()] }],
    ['a timeout', { error: new CarrierNoAnswerError() }],
  ])('throws on %s, so the parcel counts as possibly created', async (_name, reply) => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, reply);

    // Act
    const error: unknown = await create().catch((thrown: unknown) => thrown);

    // Assert
    expect(error instanceof CarrierNoAnswerError || error instanceof CarrierUnavailableError).toBe(true);
    expect(bodiesOf(carrier, 'POST', '/v1/parcels/bulk')).toHaveLength(1);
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
    carrier.on(CREATE, bulk([]));

    // Act and assert
    expect(await create()).toEqual([]);
    expect(signals.seen).toEqual(['create answer_unreadable']);
  });
});

describe('a reference the carrier has already', () => {
  it.each([400, 409])('is never a refusal when a %s says so of the whole request', async (status) => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, problem(status, DUPLICATE));

    // Act and assert: nothing found leaves it open, and the parcel itself is taken
    expect(await create()).toEqual([]);
    carrier.on(FIND, listed([row()]));
    expect(await create()).toEqual([yes]);
  });

  it.each<[string, Reply, unknown[]]>([
    ['the parcel is there: accepted', listed([row()]), [yes]],
    ['the parcel collects what ours does: accepted', listed([row({ amount: 4500 })]), [yes]],
    ['it collects an older amount: left out', listed([row({ amount: 4000 })]), []],
    ['there seems to be none: left out', listed([]), []],
    ['the lookup has no answer: left out', { status: 500 }, []],
    ['the lookup is rate limited: left out', { status: 429 }, []],
    ['the lookup refuses the login: left out', { status: 401 }, []],
    ['the lookup answers another parcel: left out', listed([row({ externalId: '1' })]), []],
    ['the lookup breaks on our side: left out', { error: new TypeError('synthetic') }, []],
  ])('is looked up once, and when %s', async (_name, found, expected) => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, bulk([], [failed(DUPLICATE)], 400)).on(FIND, found);

    // Act and assert
    expect(await create()).toEqual(expected);
    expect(bodiesOf(carrier, 'POST', '/v1/parcels/search')).toHaveLength(1);
    expect(bodiesOf(carrier, 'POST', '/v1/parcels/bulk')).toHaveLength(1);
  });
});
