import { CarrierAuthError, CarrierNoAnswerError, CarrierRateLimitedError, CarrierUnavailableError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { Reply } from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';
import { parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';
import { commune, COMMUNES, CREATE, DESKS, FEES, KEY, listed, world } from '../fixtures/adapter-world';

const second = parcelOf({ reference: '9002' });
const to = (over: object) => parcelOf({ recipient: { ...parcelOf().recipient, ...over } });
const accepted = {
  kind: 'accepted',
  reference: '9001',
  trackingNumber: 'L-214DMUF',
  carrierParcelId: null,
  awaitingValidation: false,
};
const refused = (detail: string | null, reason = 'carrierRejected') => ({
  kind: 'rejected',
  reference: '9001',
  reason,
  detail,
});

describe('making a parcel', () => {
  it("sends one request in the carrier's spelling, with the key in the query only", async () => {
    // Arrange
    const { site, create } = world();

    // Act
    const outcomes = await create();

    // Assert
    const [sent, ...others] = site.asked.filter(({ method }) => method === 'POST');
    expect(outcomes).toEqual([accepted]);
    expect(others).toEqual([]);
    expect(sent?.body).toBeUndefined();
    expect(JSON.stringify(sent?.headers)).not.toContain(KEY);
    expect(Object.fromEntries(sent?.url.searchParams ?? [])).toMatchObject({
      apiKey: KEY,
      commune: 'BAB-EZZOUAR',
      wilaya: '16',
      price: '4500',
      fraisDeLivraison: '0',
      IdCommande: '9001',
    });
  });

  it('keeps a parcel the carrier put a fee on, and reports it (D5700)', async () => {
    // Arrange
    const { site, signals, create } = world();
    site.on(CREATE, { json: { success: 'L-214DMUF', 'Frais de livraison': 1000 } });

    // Act
    const outcomes = await create();

    // Assert
    expect(outcomes).toEqual([accepted]);
    expect(signals.seen).toEqual(['create fee_added']);
  });

  it('says no only for a missing parameter, without the words of the carrier', async () => {
    // Arrange
    const { site, create } = world();
    site.on(CREATE, { status: 400, json: { error: 'Missing parameter: phone 0555000001' } });

    // Act and assert
    expect(await create()).toEqual([refused('carrier-missing-parameter')]);
  });

  it.each<[string, Reply]>([
    ['another 400', { status: 400, json: { error: 'Erreur interne' } }],
    ['a 404', { status: 404, json: 'introuvable' }],
    ['a 200 without a number', { json: { success: true } }],
    ['a page', { text: '<html>' }],
  ])('leaves %s open: the parcel may exist (D5709)', async (_name, reply) => {
    // Arrange
    const { site, signals, create } = world();
    site.on(CREATE, reply);

    // Act and assert
    expect(await create()).toEqual([]);
    expect(signals.seen).toEqual(['create answer_unreadable']);
  });

  it.each([
    [{ status: 500 }, CarrierUnavailableError],
    [{ error: new CarrierNoAnswerError() }, CarrierNoAnswerError],
    [{ status: 401 }, CarrierAuthError],
    [{ status: 429 }, CarrierRateLimitedError],
  ])('throws for %j', async (reply, error) => {
    // Arrange
    const { site, create } = world();
    site.on(CREATE, reply);

    // Act and assert
    await expect(create()).rejects.toThrow(error);
  });

  it.each([{ status: 401 }, { status: 429 }, { status: 500 }])(
    'keeps the first parcel when the second gets %j, and leaves the second open',
    async (reply) => {
      // Arrange
      const { site, create } = world();
      const replies: Reply[] = [{ json: { success: 'L-214DMUF' } }, reply];
      site.on(CREATE, () => replies.shift() ?? { status: 404 });

      // Act and assert
      expect(await create(parcelOf(), second)).toEqual([accepted]);
    },
  );

  it('puts no key in an error, a signal or a pause', async () => {
    // Arrange
    const { site, reports, pace, create } = world();

    // Act
    site.on(CREATE, { status: 404, json: 'introuvable' });
    await create();
    site.on(CREATE, { status: 429 });
    const error: unknown = await create().catch((thrown: unknown) => thrown);

    // Assert
    expect(error).toBeInstanceOf(CarrierRateLimitedError);
    expect(pace.holds.size).toBe(1);
    expect(reports).toHaveLength(1);
    expect([String(error), JSON.stringify([error, reports]), ...pace.holds.keys()].join()).not.toContain(KEY);
  });
});

describe('a parcel that is not sent', () => {
  const quiet = async ({ site, create }: ReturnType<typeof world>, input = parcelOf()) => {
    const outcomes = await create(input);
    return { outcomes, posts: site.sent('POST').length };
  };

  it('waits for the flag', async () => {
    // Act
    const { outcomes, posts } = await quiet(world({ isOpen: false }));

    // Assert
    expect([outcomes, posts]).toEqual([[refused('carrier-not-open')], 0]);
  });

  it.each<[string, readonly unknown[]]>([
    ['nowhere', [commune('Alger Centre', '16')]],
    ['twice', [commune('Bab Ezzouar', '16'), commune('BAB EZZOUAR', '16')]],
  ])('refuses a commune listed %s, and guesses none', async (_name, rows) => {
    // Arrange
    const at = world();
    at.site.on(COMMUNES, listed(rows));

    // Act
    const { outcomes, posts } = await quiet(at);

    // Assert
    expect([outcomes, posts]).toEqual([[refused(null, 'townUnavailable')], 0]);
    expect(at.signals.seen).toEqual(['places place_unmatched']);
  });

  it('refuses a wilaya without a price', async () => {
    // Act
    const { outcomes, posts } = await quiet(world(), to({ wilayaCode: '06', communeOns: 601 }));

    // Assert
    expect([outcomes, posts]).toEqual([[refused(null, 'provinceUnavailable')], 0]);
  });

  it('refuses a desk where the carrier has none', async () => {
    // Arrange
    const at = world();
    at.site.on(DESKS, listed([]));

    // Act
    const { outcomes, posts } = await quiet(at, parcelOf({ deliveryType: 'desk' }));

    // Assert
    expect([outcomes, posts]).toEqual([[refused(null, 'townUnavailable')], 0]);
  });

  it.each<[string, Reply]>([
    [FEES, { status: 500 }],
    [COMMUNES, { error: new CarrierNoAnswerError() }],
  ])('is tried again when %s fails: nothing was sent (issue 716)', async (route, reply) => {
    // Arrange
    const { site, signals, create } = world();
    site.on(route, reply);

    // Act and assert
    await expect(create()).rejects.toMatchObject({ code: 'carriers.unavailable', notSent: true });
    expect(site.sent('POST')).toEqual([]);
    expect(signals.seen).toEqual([]);
  });

  it.each<Reply>([{ text: '<html>' }, { error: new TypeError('synthetic') }])(
    'is refused when the prices give %j',
    async (reply) => {
      // Arrange
      const at = world();
      at.site.on(FEES, reply);

      // Act
      const { outcomes, posts } = await quiet(at);

      // Assert
      expect([outcomes, posts]).toEqual([[refused('places-unreadable')], 0]);
    },
  );

  it('never says so of a call whose first parcel is out', async () => {
    // Arrange: the second parcel goes to another wilaya, whose communes cannot be read
    const { site, create } = world();
    const elsewhere = parcelOf({
      reference: '9002',
      recipient: { ...parcelOf().recipient, wilayaCode: '28', communeOns: 2801 },
    });
    const towns = [listed([commune('Bab Ezzouar', '16')]), { status: 500 }];
    site.on(COMMUNES, () => towns.shift() ?? { status: 500 });

    // Act and assert
    expect(await create(parcelOf(), elsewhere)).toEqual([accepted]);
    expect(site.sent('POST')).toHaveLength(1);
  });
});

describe('where a parcel goes', () => {
  it('sends a commune of a new wilaya under the wilaya it came from', async () => {
    // Arrange
    const { site, create } = world();

    // Act
    await create(to({ wilayaCode: '68', communeOns: 2820 }));

    // Assert
    const { searchParams } = site.asked.at(-1)?.url ?? new URL('https://none.example.dz');
    expect([searchParams.get('wilaya'), searchParams.get('commune')]).toEqual(['28', 'Bou Saada']);
  });

  it('asks for a desk, and reads the lists once for two parcels', async () => {
    // Arrange
    const { site, create } = world();

    // Act
    const outcomes = await create(parcelOf({ deliveryType: 'desk' }), { ...second, deliveryType: 'desk' });

    // Assert
    expect(outcomes.map(({ kind }) => kind)).toEqual(['accepted', 'accepted']);
    expect(site.sent('POST').every((address) => address.includes('stop_desk=2'))).toBe(true);
    expect(site.sent('GET')).toHaveLength(3);
  });
});
