import { CarrierAuthError, CarrierNoAnswerError, CarrierRateLimitedError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';
import { AT, bulk, CREATE, failed, FIND, made, no, PARCEL, row, world, yes } from '../fixtures/adapter-world';
import { accountOf, bodiesOf, KEY, listed, paceOf, type Reply } from '../fixtures/fake-zr';
import { SEARCH_HUBS, SEARCH_TERRITORIES, SEARCH_WORKFLOWS } from '../fixtures/places';

const failing = (route: string, reply: Reply) => {
  const { carrier, create } = world();
  carrier.on(route, reply).on(CREATE, bulk([made()]));
  return { create, creates: () => bodiesOf(carrier, 'POST', '/v1/parcels/bulk') };
};

describe('what stops a parcel before anything is sent', () => {
  it.each<[string, Reply]>([
    [SEARCH_TERRITORIES, { status: 500 }],
    [SEARCH_WORKFLOWS, { error: new CarrierNoAnswerError() }],
  ])('sends nothing and says so when %s fails, so the parcel is tried again (issue 716)', async (route, reply) => {
    // Arrange
    const { create, creates } = failing(route, reply);

    // Act and assert
    await expect(create(parcelOf())).rejects.toMatchObject({ code: 'carriers.unavailable', notSent: true });
    expect(creates()).toEqual([]);
  });

  it.each<[string, Reply]>([
    [SEARCH_HUBS, { status: 403 }],
    [SEARCH_HUBS, { error: new TypeError('synthetic') }],
  ])('refuses the parcel when %s gives something no later try would mend', async (route, reply) => {
    // Arrange
    const { create, creates } = failing(route, reply);

    // Act and assert
    expect(await create(parcelOf({ deliveryType: 'desk' }))).toEqual([no('places-unreadable')]);
    expect(creates()).toEqual([]);
  });

  it.each([
    [401, new CarrierAuthError()],
    [429, new CarrierRateLimitedError(30)],
  ])('throws on a %s of a lookup, for the whole account', async (status, expected) => {
    // Arrange
    const { create, creates } = failing(SEARCH_WORKFLOWS, { status });

    // Act and assert
    await expect(create()).rejects.toStrictEqual(expected);
    expect(creates()).toEqual([]);
  });

  it('refuses the parcel when the workflow has no state of that name', async () => {
    // Arrange
    const { create, creates } = failing(SEARCH_WORKFLOWS, listed([{ isDefault: true, states: [] }]));

    // Act and assert
    expect(await create()).toEqual([no('parcel-state-unknown')]);
    expect(creates()).toEqual([]);
  });

  it('says nothing was sent when the slower pace of creates stops it, after its lookups', async () => {
    // Arrange
    const pace = paceOf({
      consumeRule: ({ capacity }) => Promise.resolve({ allowed: capacity > 2, retryAfterSeconds: 60 }),
    });
    const { carrier, create } = world({ pace });

    // Act and assert
    await expect(create()).rejects.toMatchObject({ retryAfterSeconds: 60, notSent: true });
    expect(carrier.asked).toHaveLength(2);
    expect(bodiesOf(carrier, 'POST', '/v1/parcels/bulk')).toEqual([]);
  });

  it('refuses an amount over what the carrier collects, and takes the maximum itself', async () => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, bulk([made()]));

    // Act and assert
    expect(await create(parcelOf({ collect: 150_001 }))).toEqual([no('amount-over-maximum')]);
    expect(carrier.asked).toEqual([]);
    expect(await create(parcelOf({ collect: 150_000 }))).toEqual([yes]);
  });

  it('sends nothing at all once the flag is off, while lookup and cancel go on (D5404)', async () => {
    // Arrange
    const { adapter, carrier, create } = world({ isOpen: false });
    carrier.on(FIND, listed([row()])).on(`DELETE ${AT}`, { status: 204 });

    // Act and assert
    expect(await create()).toEqual([no('carrier-not-open')]);
    expect(carrier.asked).toEqual([]);
    expect(await adapter.findParcel(accountOf(), '9001', carrier.call)).toEqual(yes);
    expect(await adapter.cancel(accountOf(), PARCEL, carrier.call)).toBe(true);
  });
});

describe('what leaves the adapter', () => {
  it('sends each account its own login, and shares no list between two', async () => {
    // Arrange
    const { adapter, carrier } = world();
    carrier.on(CREATE, bulk([made()]));
    const other = accountOf({ accountId: '8', credentials: { apiKey: 'key-b', tenantId: 'tenant-b' } });

    // Act
    await adapter.createParcels(accountOf(), [parcelOf()], carrier.call);
    const first = carrier.asked.splice(0);
    await adapter.createParcels(other, [parcelOf()], carrier.call);

    // Assert
    const logins = (asked: typeof first) => [
      ...new Set(asked.map(({ headers }) => `${String(headers['X-Api-Key'])} ${String(headers['X-Tenant'])}`)),
    ];
    expect([logins(first), logins(carrier.asked)]).toEqual([[`${KEY} synthetic-tenant`], ['key-b tenant-b']]);
    expect(carrier.asked).toHaveLength(first.length);
  });

  it("never quotes the key, the buyer or the carrier's words in an outcome or an error", async () => {
    // Arrange
    const { carrier, create } = world();
    carrier.on(CREATE, bulk([], [failed('General.Validation')], 400));
    const refused = await create();
    carrier.on(CREATE, { status: 403, text: `${KEY} Synthetic Buyer +213555000001` });

    // Act
    const error: unknown = await create().catch((thrown: unknown) => thrown);

    // Assert
    expect(refused).toEqual([no('carrier-refused')]);
    expect(`${JSON.stringify(refused)} ${String(error)} ${JSON.stringify(error)}`).not.toMatch(/synthetic|555000001/i);
  });
});
