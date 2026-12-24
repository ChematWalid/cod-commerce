import { describe, expect, it } from 'vitest';
import { isWaiting, situationStatusOf, STATUS_TABLE, trackingStatusOf } from '../../domain/statuses';

const MAPPED = Object.entries(STATUS_TABLE.states).flatMap(([status, raws]) => raws.map((raw) => [raw, status]));

describe('the state table', () => {
  it.each(MAPPED.filter(([, status]) => status !== 'returned'))('maps %s to %s on the way out', (raw = '', status) => {
    expect(trackingStatusOf(raw, false)).toBe(status);
  });

  it.each([...STATUS_TABLE.unmappedStates, 'un_etat_inconnu', ''])('maps %s to nothing', (raw) => {
    expect([trackingStatusOf(raw, false), trackingStatusOf(raw, true)]).toEqual([null, null]);
  });

  it('lists each state the docs name once, 19 in all', () => {
    // Act
    const all = [...MAPPED.map(([raw]) => raw), ...STATUS_TABLE.unmappedStates];

    // Assert
    expect([all.length, new Set(all).size]).toEqual([19, 19]);
  });

  it('says a parcel on its way back is returning, and never delivered', () => {
    expect(trackingStatusOf('vers_wilaya', true)).toBe('returning');
    expect(trackingStatusOf('sortie_en_livraison', true)).toBe('returning');
    for (const paid of ['livre', 'encaisse', 'recouvert']) expect(trackingStatusOf(paid, true)).toBeNull();
  });

  it('says returned only of a return the merchant took', () => {
    expect(trackingStatusOf('recupere_par_fournisseur', true)).toBe('returned');
    expect(trackingStatusOf('recupere_par_fournisseur', false)).toBeNull();
    expect(trackingStatusOf('attente_recuperation_fournisseur', false)).toBe('returning');
  });
});

describe('isWaiting', () => {
  it('knows a parcel that is not ready, one that is or was, and one it cannot tell', () => {
    expect(isWaiting('commande_recue')).toBe(true);
    for (const state of ['pret_a_expedier', 'livre', 'recupere_par_fournisseur', 'colis_recuperer'])
      expect(isWaiting(state)).toBe(false);
    expect(isWaiting('un_etat_inconnu')).toBeNull();
  });
});

describe('situationStatusOf', () => {
  it.each([
    ['ne_repond_pas_2', 'delivery-failed'],
    ['Commande annulée', 'delivery-failed'],
    ['reporter_a_une_date_ulterieure', 'suspended'],
    ['appel_telephonique', null],
  ])('says of %s while out for delivery: %s', (situation, expected) => {
    expect(situationStatusOf(situation, 'out-for-delivery')).toBe(expected);
  });

  it('says nothing of the same words before anything is shipped', () => {
    expect(situationStatusOf('ne_repond_pas_1', 'awaiting-validation')).toBeNull();
  });
});
