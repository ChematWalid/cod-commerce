import { CarrierAuthError, CarrierNoAnswerError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';
import { AT, bulk, CREATE, EXCHANGE, FIND, ID, made, no, row, world, yes } from '../fixtures/adapter-world';
import { bodiesOf, guid, listed, problem, type Reply } from '../fixtures/fake-zr';

const OLD = { reference: '8000', trackingNumber: 'zr-0', carrierParcelId: guid(80) };
const exchange = (reference = '9001') => parcelOf({ reference, exchangeOf: OLD, collect: 0, goodsValue: 4500 });
const MADE: Reply = { status: 201, json: { newParcelId: ID, returnParcelId: null, originalParcelId: guid(80) } };

describe('an exchange', () => {
  it('names the old parcel, collects nothing, and reads the number of the new one', async () => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(EXCHANGE, MADE).on(`GET ${AT}`, { json: row() });

    // Act
    const outcomes = await create(exchange());

    // Assert
    expect(outcomes).toEqual([yes]);
    expect(bodiesOf(carrier, 'POST', '/v1/parcels/exchange')).toMatchObject([
      { originalParcelId: guid(80), externalId: '9001', amount: 0 },
    ]);
  });

  it('is refused before anything is sent when we do not know the id of the old parcel', async () => {
    // Arrange
    const { carrier, create } = world();

    // Act and assert
    expect(await create(parcelOf({ exchangeOf: { ...OLD, carrierParcelId: null } }))).toEqual([
      no('original-parcel-unknown'),
    ]);
    expect(carrier.asked).toEqual([]);
  });

  it.each<[string, Reply]>([
    ['fails', { status: 500 }],
    ['is rate limited', { status: 429 }],
    ['refuses the login', { status: 401 }],
    ['has no number', { json: row({ trackingNumber: null }) }],
    ['answers another parcel', { json: row({ id: guid(2) }) }],
  ])('counts as possibly made when the new parcel is there and its reading %s', async (_name, reading) => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(EXCHANGE, MADE).on(`GET ${AT}`, reading);

    // Act and assert
    expect(await create(exchange())).toEqual([]);
    expect(bodiesOf(carrier, 'POST', '/v1/parcels/exchange')).toHaveLength(1);
  });

  it('that is refused is the parcel the carrier has under our reference', async () => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(EXCHANGE, problem(400)).on(FIND, listed([row({ amount: 0 })]));

    // Act and assert
    expect(await create(exchange())).toEqual([yes]);
  });

  it.each<[string, Reply]>([
    ['finds none', listed([])],
    ['cannot tell', { status: 500 }],
    ['finds one that collects another amount', listed([row({ amount: 4500 })])],
  ])('that is refused stays open when the lookup %s, since a duplicate has no code here', async (_name, found) => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(EXCHANGE, problem(400)).on(FIND, found);

    // Act and assert
    await expect(create(exchange())).rejects.toBeInstanceOf(CarrierNoAnswerError);
  });

  it.each<[string, Reply, new () => Error]>([
    ['401', { status: 401 }, CarrierAuthError],
    ['an unreadable yes', { status: 201, json: {} }, CarrierNoAnswerError],
  ])('throws on %s when it is all that was sent', async (_name, reply, expected) => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(EXCHANGE, reply);

    // Act and assert
    await expect(create(exchange())).rejects.toBeInstanceOf(expected);
  });

  it('does not say "nothing was made" of a parcel that went out before it', async () => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, bulk([made()])).on(EXCHANGE, { status: 401 });

    // Act and assert
    expect(await create(parcelOf(), exchange('9002'))).toEqual([yes]);
  });
});
