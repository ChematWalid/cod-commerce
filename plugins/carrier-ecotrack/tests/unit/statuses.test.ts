import { TRACKING_STATUSES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { isCancelled, isWaiting, STATUS_TABLE, trackingStatusOf } from '../../domain/statuses';

const MAPPED = Object.entries(STATUS_TABLE.mapped).flatMap(([status, raws]) => raws.map((raw) => [raw, status]));
const NOT_MAPPED = [...STATUS_TABLE.cancelled, ...STATUS_TABLE.waiting];
const ALL = [...MAPPED.map(([raw = '']) => raw), ...NOT_MAPPED];

describe('the status table', () => {
  it.each(MAPPED)('maps %s to %s, however it is spelled', (raw = '', status) => {
    // Arrange
    const spelled = ` ${raw.toUpperCase().replaceAll('_', ' ')} `;

    // Act and assert
    expect(TRACKING_STATUSES).toContain(status);
    expect([trackingStatusOf(raw), trackingStatusOf(spelled)]).toEqual([status, status]);
  });

  it('reads the accented spelling the docs also use', () => {
    expect(trackingStatusOf('payé_et_archivé')).toBe('delivered');
  });

  it('says delivered and returned, which move money and stock, for these words only', () => {
    // Assert
    expect(STATUS_TABLE.mapped).toMatchObject({
      delivered: ['livre_non_encaisse', 'encaisse_non_paye', 'paiements_prets', 'paye_et_archive'],
      returned: ['retour_recu', 'retour_archive'],
    });
  });

  it.each([...NOT_MAPPED, 'un_statut_inconnu', 'لا يرد', ''])('maps %j to nothing', (raw) => {
    expect(trackingStatusOf(raw)).toBeNull();
  });

  it('lists each word once, the 19 of the docs and one of a third party', () => {
    // Assert
    expect(ALL).toHaveLength(20);
    expect(new Set(ALL).size).toBe(20);
  });

  it('knows by one word only that a parcel may still wait for its validation', () => {
    expect(ALL.filter(isWaiting)).toEqual(['prete_a_expedier']);
  });

  it('knows a cancelled parcel by one word only', () => {
    // Assert
    expect(ALL.filter(isCancelled)).toEqual(['annule']);
    expect(isCancelled('Annulé')).toBe(true);
  });
});
