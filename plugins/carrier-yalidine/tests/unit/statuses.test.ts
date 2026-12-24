import { TRACKING_STATUSES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { isCancelled, STATUS_TABLE, trackingStatusOf } from '../../domain/statuses';

const MAPPED = Object.entries(STATUS_TABLE.mapped).flatMap(([status, raws]) => raws.map((raw) => [raw, status]));
const NOT_MAPPED = [...STATUS_TABLE.cancelled, ...STATUS_TABLE.unmapped];

describe('the status table', () => {
  it.each(MAPPED)('maps %s to %s, however it is spelled', (raw = '', status) => {
    // Arrange
    const plain = ` ${raw
      .normalize('NFD')
      .replaceAll(/\p{Mn}/gu, '')
      .toUpperCase()} `;

    // Act and assert
    expect(TRACKING_STATUSES).toContain(status);
    expect([trackingStatusOf(raw), trackingStatusOf(plain)]).toEqual([status, status]);
  });

  it('says delivered and returned, which move money and stock, for one text each', () => {
    // Assert
    expect(STATUS_TABLE.mapped).toMatchObject({ delivered: ['Livré'], returned: ['Retourné au vendeur'] });
  });

  it.each([...NOT_MAPPED, 'Un statut inconnu', ''])('maps %s to nothing', (raw) => {
    expect(trackingStatusOf(raw)).toBeNull();
  });

  it('lists each text once, 40 in all', () => {
    // Act
    const all = [...MAPPED.map(([raw]) => raw), ...NOT_MAPPED];

    // Assert
    expect(all).toHaveLength(40);
    expect(new Set(all).size).toBe(40);
  });

  it('knows a cancelled parcel by its two texts only', () => {
    // Act
    const all = [...MAPPED.map(([raw = '']) => raw), ...NOT_MAPPED];

    // Assert
    expect(all.filter(isCancelled)).toEqual(['Annulé', 'Supprimé']);
  });
});
