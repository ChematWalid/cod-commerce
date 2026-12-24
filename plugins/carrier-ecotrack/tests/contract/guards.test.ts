import { CarrierAuthError, CarrierNoAnswerError, CarrierRateLimitedError, CarrierUnavailableError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  manyOf,
  METHODS,
  pageOf,
  type Reply,
  ROUTES,
  row,
  settled,
  statusesOf,
  world,
} from '../fixtures/ecotrack-world';

describe.each(METHODS)('$name', ({ name, route, run }) => {
  it.each<[string, Reply, Error]>([
    ['no answer', { error: new CarrierNoAnswerError() }, new CarrierNoAnswerError()],
    ['a carrier that cannot be reached', { error: new CarrierUnavailableError() }, new CarrierUnavailableError()],
    ['a 401', { status: 401 }, new CarrierAuthError()],
    ['a 200 that refuses the token', { json: { success: false, message: 'INVALID_TOKEN' } }, new CarrierAuthError()],
    ['a 429 with a delay', { status: 429, headers: { 'retry-after': '9' } }, new CarrierRateLimitedError(9)],
    ['a 429 without one', { status: 429 }, new CarrierRateLimitedError(30)],
    ['a 500', { status: 500 }, new CarrierUnavailableError()],
  ])('throws on %s, and does not ask again', async (_name, reply, expected) => {
    // Arrange
    const w = world();
    w.site.on(route, reply);

    // Act and assert
    await expect(run(w)).rejects.toStrictEqual(expected);
    expect(w.sentTo(route)).toHaveLength(1);
  });

  it('believes and reports nothing but JSON', async () => {
    // Arrange
    const w = world();
    w.site.on(route, { text: '<html>success</html>' });

    // Act
    const answer = await settled(run(w));

    // Assert: a label is no JSON, so an unusable one is none
    expect(answer).toStrictEqual(name === 'getLabels' ? null : new CarrierNoAnswerError());
    expect(w.seen).toHaveLength(1);
  });

  it('sends nothing during a pause the carrier asked for', async () => {
    // Arrange
    const w = world();
    w.site.on(route, { status: 429, headers: { 'retry-after': '9' } });
    await settled(run(w));
    const sent = w.site.asked.length;

    // Act
    const answer = await settled(run(w));

    // Assert
    expect(answer).toMatchObject({ retryAfterSeconds: 9, notSent: true });
    expect(w.site.asked).toHaveLength(sent);
  });
});

describe('an endless answer', () => {
  const PRICE = { wilaya_id: 16, tarif: '400', tarif_stopdesk: '250' };

  it.each<[string, string, Reply]>([
    ['createParcels', ROUTES.create, { json: { results: manyOf(101, { success: true, tracking: 'ECO1' }) } }],
    ['findParcel', ROUTES.find, pageOf(Array(101).fill(row()))],
    ['getStatuses', ROUTES.statuses, statusesOf(manyOf(101, { status: 'en_hub', activity: [] }))],
    ['syncPrices', ROUTES.fees, { json: { livraison: Array(101).fill(PRICE) } }],
  ])('is refused whole by %s', async (name, route, reply) => {
    // Arrange
    const w = world();
    w.site.on(route, reply);
    const method = METHODS.find((candidate) => candidate.name === name);

    // Act and assert
    await expect(method?.run(w)).rejects.toBeInstanceOf(CarrierNoAnswerError);
  });
});
