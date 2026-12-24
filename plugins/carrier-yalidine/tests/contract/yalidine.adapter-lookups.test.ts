import { CarrierNoAnswerError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { AT, FIND, no, PARCEL, row, world } from '../fixtures/adapter-world';
import { accountOf, listed, type Reply } from '../fixtures/fake-yalidine';

describe('findParcel', () => {
  it('answers null only for a whole empty list', async () => {
    // Arrange
    const { adapter, carrier } = world();

    // Act and assert
    expect(await adapter.findParcel(accountOf(), '9001', carrier.call)).toBeNull();
  });

  it('frees the reference of a cancelled parcel', async () => {
    // Arrange
    const { adapter, carrier } = world();
    carrier.on(FIND, listed([row({ last_status: 'Supprimé' })]));

    // Act and assert
    expect(await adapter.findParcel(accountOf(), '9001', carrier.call)).toEqual(no('parcel-cancelled'));
  });

  it.each<[string, Reply]>([
    ['another order', listed([row({ order_id: '90010' })])],
    ['two parcels', listed([row(), row({ tracking: 'yal-2' })])],
    ['an empty page of a longer list', { json: { has_more: false, total_data: 1, data: [] } }],
    ['a list that has more', { json: { has_more: true, total_data: 1, data: [row()] } }],
  ])('throws on %s, and reports it', async (_name, reply) => {
    // Arrange
    const { adapter, carrier, signals } = world();
    carrier.on(FIND, reply);

    // Act and assert
    await expect(adapter.findParcel(accountOf(), '9001', carrier.call)).rejects.toBeInstanceOf(CarrierNoAnswerError);
    expect(signals.seen).toEqual(['find answer_unreadable']);
  });
});

describe('cancel', () => {
  it.each<[string, Reply, Reply | undefined, boolean]>([
    ['deleted', { json: [{ tracking: 'yal-1', deleted: true }] }, undefined, true],
    [
      'not deleted, but cancelled before',
      { json: [{ tracking: 'yal-1', deleted: false }] },
      listed([row({ last_status: 'Annulé' })]),
      true,
    ],
    [
      'not deleted, and on its way',
      { json: [{ tracking: 'yal-1', deleted: false }] },
      listed([row({ last_status: 'Livré' })]),
      false,
    ],
    ['another parcel deleted', { json: [{ tracking: 'yal-2', deleted: true }] }, listed([row()]), false],
  ])('answers for a parcel %s', async (_name, deleted, found, expected) => {
    // Arrange
    const { adapter, carrier } = world();
    carrier.on(`DELETE ${AT}`, deleted);
    if (found !== undefined) carrier.on(`GET ${AT}`, found);

    // Act and assert
    expect(await adapter.cancel(accountOf(), PARCEL, carrier.call)).toBe(expected);
  });

  it('throws when the carrier says neither deleted nor what became of the parcel', async () => {
    // Arrange
    const { adapter, carrier, signals } = world();
    carrier.on(`DELETE ${AT}`, { json: [] }).on(`GET ${AT}`, listed([]));

    // Act and assert
    await expect(adapter.cancel(accountOf(), PARCEL, carrier.call)).rejects.toBeInstanceOf(CarrierNoAnswerError);
    expect(signals.seen).toEqual(['cancel answer_unreadable']);
  });
});
