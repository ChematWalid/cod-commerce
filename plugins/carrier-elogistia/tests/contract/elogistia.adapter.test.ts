import { CarrierAuthError, CarrierNoAnswerError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  account,
  CANCEL,
  COMMUNES,
  FEES,
  KEY,
  LABEL,
  listed,
  ORDER,
  refOf,
  TRACK,
  world,
} from '../fixtures/adapter-world';

const PARCEL = refOf('L-1');
const step = (Statut: string) => ({ logtext: 'x', Statut, Date: '2026-12-01 10:00:00', Tentative: '0' });
const history = (tracking: string, ...statuses: string[]) => ({ tracking, historique: statuses.map(step) });

describe('checking a key', () => {
  it('reads the communes of one wilaya with it', async () => {
    // Arrange
    const { site, adapter } = world();

    // Act
    await adapter.validateCredentials(account, site.call);

    // Assert
    expect(site.sent('GET')).toEqual([`/getMunicipalities/?wilaya=16&key=${KEY}`]);
  });

  it('says a refused key is wrong', async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(COMMUNES, { status: 401, json: { Message: "Votre apiKey n'est pas valide" } });

    // Act and assert
    await expect(adapter.validateCredentials(account, site.call)).rejects.toThrow(CarrierAuthError);
  });
});

describe('cancelling', () => {
  const changed = (over: object = {}) => ({
    json: { success: true, tracking: 'L-1', new_statue: { label: 'Annulée' }, ...over },
  });

  it("believes the carrier's yes for this parcel", async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(CANCEL, changed());

    // Act and assert
    expect(await adapter.cancel(account, PARCEL, site.call)).toBe(true);
    expect(site.sent('GET')).toEqual([`/updateOrdersStatus/?tracking=L-1&status=2&apiKey=${KEY}`]);
  });

  it.each([
    ['another status', changed({ new_statue: { label: 'À ramasser' } })],
    ['another parcel', changed({ tracking: 'L-2' })],
    ['a refusal', { status: 400, json: { success: false } }],
  ])('asks the parcel itself after %s', async (_name, reply) => {
    // Arrange
    const { site, adapter } = world();
    site.on(CANCEL, reply);
    const cancelledNow = async (Status: string) => {
      site.on(ORDER, listed([{ Tracking: 'L-1', Status }]));
      return adapter.cancel(account, PARCEL, site.call);
    };

    // Act and assert
    expect(await cancelledNow('En transit')).toBe(false);
    expect(await cancelledNow('Annulée')).toBe(true);
  });

  it('throws when nothing says how the parcel is', async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(CANCEL, { status: 400 }).on(ORDER, listed([]));

    // Act and assert
    await expect(adapter.cancel(account, PARCEL, site.call)).rejects.toThrow(CarrierNoAnswerError);
  });
});

describe('reading statuses', () => {
  it('asks for ten parcels at a time and gives only what was asked', async () => {
    // Arrange
    const { site, adapter } = world();
    const parcels = Array.from({ length: 11 }, (_, index) => refOf(`L-${String(index)}`));
    site.on(TRACK, ({ url }) => ({
      json: url.searchParams.get('tracking')?.includes(',')
        ? [history('L-1', 'Ramassée', 'En transit'), history('X-9', 'Livrée')]
        : [],
    }));

    // Act
    const events = await adapter.getStatuses(account, parcels, site.call);

    // Assert
    const sizes = site.asked.map(({ url }) => url.searchParams.get('tracking')?.split(',').length);
    expect(sizes).toEqual([10, 1]);
    expect(events.map(({ trackingNumber, status }) => [trackingNumber, status])).toEqual([
      ['L-1', 'in-desk'],
      ['L-1', 'in-transit'],
    ]);
  });

  it('asks for each parcel alone when one without a history hides the others', async () => {
    // Arrange
    const { site, signals, adapter } = world();
    site.on(TRACK, ({ url }) =>
      url.searchParams.get('tracking') === 'L-2'
        ? { json: [history('L-2', 'Livrée')] }
        : { status: 404, json: 'Commande not found or no log yet.' },
    );

    // Act
    const events = await adapter.getStatuses(account, [PARCEL, refOf('L-2')], site.call);

    // Assert
    expect(events).toMatchObject([{ trackingNumber: 'L-2', status: 'delivered' }]);
    expect(site.asked).toHaveLength(3);
    expect(signals.seen).toEqual([]);
  });

  it('throws for an answer that is not a list', async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(TRACK, { json: { Message: "Votre compte n'est pas actif." } });

    // Act and assert
    await expect(adapter.getStatuses(account, [PARCEL], site.call)).rejects.toThrow(CarrierNoAnswerError);
  });
});

describe('a label', () => {
  it('is the PDF of one parcel', async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(LABEL, { text: '%PDF-1.7 synthetic' });

    // Act
    const label = await adapter.getLabels(account, [PARCEL], site.call);

    // Assert
    expect(new TextDecoder().decode(label ?? undefined)).toBe('%PDF-1.7 synthetic');
  });

  it('is none, and reported, when the answer is a page', async () => {
    // Arrange
    const { site, signals, adapter } = world();
    site.on(LABEL, { text: '<html>' });

    // Act and assert
    expect(await adapter.getLabels(account, [PARCEL], site.call)).toBeNull();
    expect(signals.seen).toEqual(['labels answer_unreadable']);
  });
});

describe('prices', () => {
  it('gives every wilaya the carrier serves, and reports a price it cannot read', async () => {
    // Arrange
    const { site, signals, adapter } = world();
    site.on(
      FEES,
      listed([
        { wilayaID: '16', home: '400', stopdesk: '250' },
        { wilayaID: '28', home: 'x' },
      ]),
    );

    // Act
    const rates = await adapter.syncPrices(account, site.call);

    // Assert
    expect(rates).toEqual([{ provinceCode: '16', codeOns: null, home: 400, desk: 250 }]);
    expect(signals.seen).toEqual(['prices price_unreadable']);
  });

  it('are read afresh, whatever a dispatch has kept', async () => {
    // Arrange
    const { site, adapter, create } = world();
    await create();
    site.on(FEES, listed([{ wilayaID: '16', home: '500', stopdesk: '300' }]));

    // Act and assert
    expect(await adapter.syncPrices(account, site.call)).toMatchObject([{ home: 500, desk: 300 }]);
  });
});
