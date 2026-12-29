import { describe, expect, it } from 'vitest';
import {
  eventsOf,
  hasLeftSeller,
  isCancelled,
  isPartlyAccepted,
  STATUS_TABLE,
  trackingStatusOf,
} from '../../domain/statuses';

const step = (Statut: string, Date = '2023-04-17 12:19:43') => ({ logtext: 'x', Statut, Date, Tentative: '0' });
const read = (...historique: unknown[]) => eventsOf([{ tracking: 'L-1', historique }], '+01:00');

describe("the carrier's statuses", () => {
  it.each([
    ['À ramasser', 'to-desk'],
    ['Ramassée', 'in-desk'],
    ['En hub', 'in-transit'],
    ['En cours livraison', 'out-for-delivery'],
    ['Suspendue', 'suspended'],
    ['Livré', 'delivered'],
    ['Livrée & réglée', 'delivered'],
    ['Retour en transit', 'returning'],
    ['Retour remis', 'returned'],
  ])('reads %s as %s', (raw, status) => {
    // Act and assert
    expect(trackingStatusOf(raw)).toBe(status);
  });

  it('ignores accents, case and outer spaces', () => {
    // Act and assert
    expect(trackingStatusOf(' LIVREE ')).toBe('delivered');
  });

  it.each(['Retour', 'Retour reçu'])('never says the goods are back for the unexplained %s', (raw) => {
    // Act and assert
    expect(trackingStatusOf(raw)).toBe('returning');
  });

  it('knows the statuses it does not map', () => {
    // Act
    const { unmapped, partlyAccepted, draft, cancelled } = STATUS_TABLE;
    const mapped = [...unmapped, ...partlyAccepted, ...draft, ...cancelled, 'Nouveau'].map(trackingStatusOf);

    // Assert
    expect(new Set(mapped)).toEqual(new Set([null]));
    expect(isCancelled('annulee')).toBe(true);
    expect(isCancelled('Retour')).toBe(false);
  });
});

describe('a parcel the buyer kept part of', () => {
  it.each(['Partiel', 'Partiel remis', ' PARTIEL '])('is what %s says, and the carrier has had it', (raw) => {
    // Act and assert
    expect(isPartlyAccepted(raw)).toBe(true);
    expect(trackingStatusOf(raw)).toBeNull();
    expect(hasLeftSeller(read(step(raw)).events)).toBe(true);
  });

  it('is said by no other word', () => {
    // Arrange
    const { mapped, unmapped, draft, cancelled } = STATUS_TABLE;
    const others = [...Object.values(mapped).flat(), ...unmapped, ...draft, ...cancelled, 'Nouveau', ''];

    // Act and assert
    expect(others.filter(isPartlyAccepted)).toEqual([]);
  });
});

describe("a parcel's history", () => {
  it('dates each step in local time and gives the same key at every read', () => {
    // Act
    const [first, second] = [read(step('Ramassée')), read(step('Ramassée'))];

    // Assert
    expect(first).toEqual({
      isWhole: true,
      events: [
        {
          trackingNumber: 'L-1',
          status: 'in-desk',
          rawStatus: 'Ramassée',
          occurredAt: '2023-04-17T12:19:43+01:00',
          eventKey: '2023-04-17T12:19:43+01:00 Ramassée',
        },
      ],
    });
    expect(second).toEqual(first);
  });

  it('says a parcel is gone only when "cancelled" is its latest word and it never left the seller', () => {
    // Act
    const { events } = read(step('À ramasser'), step('Annulée'));
    const collected = read(step('Ramassée'), step('Annulée'));
    const unclear = read(step('À ramasser'), { Statut: 5 }, step('Annulée'));
    const taken = read(step('Annulée'), step('En transit', '2023-04-18 08:00:00'));

    // Assert
    expect(events.map(({ status, isGone }) => [status, isGone])).toEqual([
      ['to-desk', undefined],
      [null, true],
    ]);
    expect(collected.events.map(({ isGone }) => isGone)).toEqual([undefined, undefined]);
    expect(unclear.events.map(({ isGone }) => isGone)).toEqual([undefined, undefined]);
    expect(taken.events.map(({ isGone }) => isGone)).toEqual([undefined, undefined]);
  });

  it('keeps two statuses of one second apart, and skips a step without a status', () => {
    // Act
    const { events, isWhole } = read(step('En transit'), step(''), step('En hub'));

    // Assert
    expect(isWhole).toBe(true);
    expect(new Set(events.map(({ eventKey }) => eventKey)).size).toBe(2);
  });

  it('keeps the other parcels beside an unreadable one, and says so', () => {
    // Act
    const { events, isWhole } = eventsOf(
      [
        { tracking: 'L-0', historique: null },
        { tracking: 'L-1', historique: [step('Livrée')] },
      ],
      '+01:00',
    );

    // Assert
    expect(events.map(({ trackingNumber }) => trackingNumber)).toEqual(['L-1']);
    expect(isWhole).toBe(false);
  });

  it('keeps the readable steps beside an unreadable one, and says so', () => {
    // Act
    const { events, isWhole } = read(step('En transit', 'hier'), { Statut: 5 }, step('Livrée'));

    // Assert
    expect(events.map(({ status }) => status)).toEqual(['delivered']);
    expect(isWhole).toBe(false);
  });
});
