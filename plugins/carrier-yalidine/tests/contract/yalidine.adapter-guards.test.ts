import { CarrierAuthError, CarrierNoAnswerError, CarrierRateLimitedError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { answers, AT, CREATE, FIND, made, no, PARCEL, refusal, row, world, yes } from '../fixtures/adapter-world';
import { accountOf, listed, paceOf, TOKEN, type Asked, type Reply } from '../fixtures/fake-yalidine';
import { parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';

describe('what stops a parcel before anything is sent', () => {
  const failing = (route: string, reply: Reply) => {
    const { carrier, create } = world();
    carrier.on(route, reply);
    return { carrier, create };
  };

  it.each<[string, Reply]>([
    ['GET /v1/wilayas/', { status: 500 }],
    ['GET /v1/centers/', { error: new CarrierNoAnswerError() }],
  ])('sends nothing and says so when %s fails, so the parcel is tried again (issue 716)', async (route, reply) => {
    // Arrange
    const { carrier, create, signals } = world();
    carrier.on(route, reply);

    // Act and assert
    await expect(create(parcelOf({ deliveryType: 'desk' }))).rejects.toMatchObject({
      code: 'carriers.unavailable',
      notSent: true,
    });
    expect(carrier.sent('POST')).toEqual([]);
    expect(signals.seen).toEqual([]);
  });

  it.each<[string, Reply]>([
    ['GET /v1/communes/', { status: 403 }],
    ['GET /v1/centers/', { error: new TypeError('synthetic') }],
  ])('refuses the parcel when %s gives something no later try would mend', async (route, reply) => {
    // Arrange
    const { carrier, create } = failing(route, reply);

    // Act and assert
    expect(await create(parcelOf({ deliveryType: 'desk' }))).toEqual([no('places-unreadable')]);
    expect(carrier.sent('POST')).toEqual([]);
  });

  it.each<Reply>([{ status: 500 }, { error: new CarrierNoAnswerError() }])(
    'never says nothing was sent once the create is out, whether it or its lookup gets %j',
    async (reply) => {
      // Arrange
      const lost = world();
      lost.carrier.on(CREATE, reply);
      const refusedThenLost = world();
      refusedThenLost.carrier.on(CREATE, answers({ '9001': refusal })).on(FIND, reply);

      // Act
      const error: unknown = await lost.create().catch((thrown: unknown) => thrown);
      const outcomes = await refusedThenLost.create();

      // Assert
      expect(error).toBeInstanceOf(Error);
      expect((error as { notSent?: boolean }).notSent ?? false).toBe(false);
      expect(outcomes).toEqual([]);
    },
  );

  it.each([
    [401, new CarrierAuthError()],
    [429, new CarrierRateLimitedError(30)],
  ])('throws on a %s of a lookup, for the whole account', async (status, expected) => {
    // Arrange
    const { carrier, create } = failing('GET /v1/communes/', { status });

    // Act and assert
    await expect(create()).rejects.toStrictEqual(expected);
    expect(carrier.sent('POST')).toEqual([]);
  });

  it('says nothing was sent when our own pace stops the create itself, after its lookups', async () => {
    // Arrange: two turns for the lookups of a home parcel, none for the create
    let turns = 2;
    const pace = paceOf({
      consumeRule: () => Promise.resolve({ allowed: (turns -= 1) >= 0, retryAfterSeconds: 60 }),
    });
    const { carrier, create, signals } = world({ pace });

    // Act and assert
    await expect(create()).rejects.toMatchObject({ retryAfterSeconds: 60, notSent: true });
    expect(carrier.sent('GET')).toHaveLength(2);
    expect(carrier.sent('POST')).toEqual([]);
    expect(signals.seen).toEqual([]);
  });

  it('leaves a create that went out open when only its lookup is put off', async () => {
    // Arrange
    let isPostOut = false;
    const pace = paceOf({
      consumeRule: () => Promise.resolve({ allowed: !isPostOut, retryAfterSeconds: 60 }),
    });
    const { carrier, create } = world({ pace });
    carrier.on(CREATE, () => {
      isPostOut = true;
      return answers({ '9001': refusal });
    });

    // Act and assert: no outcome and no error, so the parcel counts as possibly made
    expect(await create()).toEqual([]);
    expect(carrier.sent('POST')).toHaveLength(1);
  });

  it('refuses an amount over what the carrier collects, and takes the maximum itself', async () => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, answers({ '9001': made }));

    // Act and assert
    expect(await create(parcelOf({ collect: 150_001 }))).toEqual([no('amount-over-maximum')]);
    expect(carrier.asked).toEqual([]);
    expect(await create(parcelOf({ collect: 150_000 }))).toEqual([yes]);
  });

  it('refuses a commune the carrier does not list, with the reason the merchant knows', async () => {
    // Arrange
    const { carrier, create } = failing('GET /v1/communes/', listed([]));

    // Act and assert
    expect(await create()).toEqual([no(null, 'townUnavailable')]);
    expect(carrier.sent('POST')).toEqual([]);
  });

  it('refuses every parcel of an account whose departure wilaya the carrier does not list', async () => {
    // Arrange
    const { adapter, carrier } = world();
    const account = accountOf({ config: { departureWilaya: '68' } });

    // Act
    const outcomes = await adapter.createParcels(account, [parcelOf()], carrier.call);

    // Assert
    expect(outcomes).toEqual([no('departure-wilaya-unknown')]);
    expect(carrier.sent('POST')).toEqual([]);
  });

  it('sends nothing at all once the flag is off, while lookup and cancel go on (D5404)', async () => {
    // Arrange
    const { adapter, carrier, create } = world({ isOpen: false });
    carrier.on(FIND, listed([row()])).on(`DELETE ${AT}`, { json: [{ tracking: 'yal-1', deleted: true }] });

    // Act and assert
    expect(await create()).toEqual([no('carrier-not-open')]);
    expect(carrier.asked).toEqual([]);
    expect(await adapter.findParcel(accountOf(), '9001', carrier.call)).toEqual(yes);
    expect(await adapter.cancel(accountOf(), PARCEL, carrier.call)).toBe(true);
  });
});

describe('what leaves the adapter', () => {
  it('sends each account its own login and nothing of the other', async () => {
    // Arrange
    const { adapter, carrier } = world();
    carrier.on(CREATE, answers({ '9001': made }));
    const other = accountOf({ accountId: '8', credentials: { apiId: 'id-b', apiToken: 'token-b' } });

    // Act
    await adapter.createParcels(accountOf(), [parcelOf()], carrier.call);
    const first = carrier.asked.splice(0);
    await adapter.createParcels(other, [parcelOf()], carrier.call);

    // Assert
    const tokens = (asked: Asked[]) => [...new Set(asked.map(({ headers }) => headers['X-API-TOKEN']))];
    expect([tokens(first), tokens(carrier.asked)]).toEqual([[TOKEN], ['token-b']]);
    expect(carrier.asked).toHaveLength(first.length);
  });

  it("never quotes the token, the buyer or the carrier's words in an outcome or an error", async () => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, answers({ '9001': { ...refusal, message: `${TOKEN} Synthetic Buyer 0555000001` } }));
    const refused = await create();
    carrier.on(CREATE, { status: 400, text: `${TOKEN} Synthetic Buyer 0555000001` });

    // Act
    const error: unknown = await create().catch((thrown: unknown) => thrown);

    // Assert
    const said = `${JSON.stringify(refused)} ${String(error)} ${JSON.stringify(error)}`;
    expect(refused).toEqual([no('carrier-refused')]);
    expect(said).not.toMatch(/synthetic|0555000001/i);
  });
});
