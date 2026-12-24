import { CarrierAuthError, CarrierNoAnswerError, DomainError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { Reply } from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';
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
const NO_HISTORY: Reply = { status: 404, json: 'Commande not found or no log yet.' };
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

  /** A carrier that says yes to every cancel, and tells `track` of the parcel's history. */
  const willing = (track: Reply) => {
    const at = world();
    at.site
      .on(CANCEL, changed())
      .on(ORDER, listed([{ Tracking: 'L-1', Status: 'Annulée' }]))
      .on(TRACK, track);
    return { ...at, asked: () => at.site.asked.filter(({ url }) => url.pathname === '/updateOrdersStatus/') };
  };

  it.each([
    ['Ramassée'],
    ['En transit'],
    ['Retour en transit'],
    ['Perdue'],
    ['Nouveau mot'],
    // Collected, and only relabelled after.
    ['Ramassée', 'Annulée'],
  ])('never asks for a parcel that was collected: %s %s', async (...statuses) => {
    // Arrange
    const { site, adapter, asked } = willing({ json: [history('L-1', ...statuses)] });

    // Act and assert
    expect(await adapter.cancel(account, PARCEL, site.call)).toBe(false);
    expect(asked()).toEqual([]);
  });

  it.each<[string, Reply]>([
    ['has no history yet', NO_HISTORY],
    ['waits for its pickup', { json: [history('L-1', 'Brouillon', 'À ramasser', 'En cours de ramassage')] }],
    ['was cancelled there before', { json: [history('L-1', 'À ramasser', 'Annulée')] }],
  ])("believes the carrier's yes for a parcel that %s", async (_name, track) => {
    // Arrange
    const { site, adapter } = willing(track);

    // Act and assert
    expect(await adapter.cancel(account, PARCEL, site.call)).toBe(true);
    expect(site.sent('GET')).toEqual([
      `/getManyTracking/?tracking=L-1&apiKey=${KEY}`,
      `/updateOrdersStatus/?tracking=L-1&status=2&apiKey=${KEY}`,
    ]);
  });

  it.each<[string, Reply]>([
    ['a step it cannot read', { json: [{ tracking: 'L-1', historique: [step('À ramasser'), { Statut: 5 }] }] }],
    ['the history of another parcel', { json: [history('L-2', 'À ramasser')] }],
    ['a page', { text: '<html>' }],
    ['a 500', { status: 500 }],
  ])('throws before it asks for anything when it gets %s', async (_name, track) => {
    // Arrange
    const { site, adapter, asked } = willing(track);

    // Act and assert
    await expect(adapter.cancel(account, PARCEL, site.call)).rejects.toBeInstanceOf(DomainError);
    expect(asked()).toEqual([]);
  });

  it.each([
    ['another status', changed({ new_statue: { label: 'À ramasser' } })],
    ['another parcel', changed({ tracking: 'L-2' })],
    ['a refusal', { status: 400, json: { success: false } }],
  ])('asks the parcel itself after %s', async (_name, reply) => {
    // Arrange
    const { site, adapter } = world();
    site.on(CANCEL, reply).on(TRACK, NO_HISTORY);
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
    site.on(CANCEL, { status: 400 }).on(ORDER, listed([])).on(TRACK, NO_HISTORY);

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
      url.searchParams.get('tracking') === 'L-2' ? { json: [history('L-2', 'Livrée')] } : NO_HISTORY,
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
