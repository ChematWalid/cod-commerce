import { CarrierNoAnswerError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ASKED_AT, AT, PARCEL, row, world } from '../fixtures/adapter-world';
import { accountOf, listed, type Reply } from '../fixtures/fake-yalidine';

const OTHER = { ...PARCEL, reference: '9002', trackingNumber: 'yal-2' };

describe('getStatuses', () => {
  it('asks for one parcel a request and says where each is as of the question', async () => {
    // Arrange
    const { adapter, carrier } = world();
    carrier
      .on(`GET ${AT}`, listed([row({ last_status: 'Sorti en livraison' })]))
      .on('GET /v1/parcels/yal-2', listed([row({ tracking: 'yal-2', last_status: 'Colis abandonné' })]));

    // Act
    const events = await adapter.getStatuses(accountOf(), [PARCEL, OTHER], carrier.call);

    // Assert
    const present = { occurredAt: ASKED_AT, eventKey: `current|${ASKED_AT}`, isCurrent: true };
    expect(events).toEqual([
      { trackingNumber: 'yal-1', status: 'out-for-delivery', rawStatus: 'Sorti en livraison', ...present },
      { trackingNumber: 'yal-2', status: null, rawStatus: 'Colis abandonné', ...present },
    ]);
    expect(adapter.capabilities).toMatchObject({ polling: true, pollBatchSize: 1 });
  });

  it('ends the checks of a parcel the carrier cancelled, and never reads it as returned', async () => {
    // Arrange
    const { adapter, carrier } = world();
    carrier.on(`GET ${AT}`, listed([row({ last_status: 'Annulé' })]));

    // Act
    const events = await adapter.getStatuses(accountOf(), [PARCEL], carrier.call);

    // Assert
    expect(events).toMatchObject([{ status: null, rawStatus: 'Annulé', isGone: true }]);
  });

  it.each<[string, Reply]>([
    ['an empty list', listed([])],
    ['the row of another parcel', listed([row({ tracking: 'yal-9' })])],
  ])('says nothing of a parcel on %s', async (_name, reply) => {
    // Arrange
    const { adapter, carrier } = world();
    carrier.on(`GET ${AT}`, reply);

    // Act and assert
    expect(await adapter.getStatuses(accountOf(), [PARCEL], carrier.call)).toEqual([]);
  });

  it('throws on an answer it cannot read, and reports it', async () => {
    // Arrange
    const { adapter, carrier, signals } = world();
    carrier.on(`GET ${AT}`, { json: { data: 'none' } });

    // Act and assert
    await expect(adapter.getStatuses(accountOf(), [PARCEL], carrier.call)).rejects.toBeInstanceOf(CarrierNoAnswerError);
    expect(signals.seen).toEqual(['statuses answer_unreadable']);
  });
});
