import { describe, expect, it } from 'vitest';
import { addsFee, createAnswer, feeList, missingParameter, statusChange } from '../../domain/answers';

describe('the answer to a create', () => {
  it('takes the tracking number from success', () => {
    // Act
    const answer = createAnswer.parse({ success: 'L-214DMUF', 'Frais de livraison': 0 });

    // Assert
    expect(answer.success).toBe('L-214DMUF');
    expect(addsFee(answer)).toBe(false);
  });

  it.each([1000, '1000', 'inconnu'])('sees the fee %s the carrier put on a parcel sent with none', (fee) => {
    // Act
    const answer = createAnswer.parse({ success: 'L-1', 'Frais de livraison': fee });

    // Assert
    expect(addsFee(answer)).toBe(true);
  });

  it('sees no fee in an answer that names none', () => {
    // Act and assert
    expect(addsFee(createAnswer.parse({ success: 'L-1' }))).toBe(false);
  });

  it.each([{ success: true }, { success: '' }, { success: 'Commande ajoutée' }, {}, 'ok'])(
    'cannot be read from %j',
    (body) => {
      // Act and assert
      expect(createAnswer.safeParse(body).success).toBe(false);
    },
  );

  it('is a sure refusal only for a missing parameter (D5709)', () => {
    // Act
    const sure = missingParameter.safeParse({ error: 'Missing parameter: commune' });
    const unknown = missingParameter.safeParse({ error: 'Erreur interne' });

    // Assert
    expect([sure.success, unknown.success]).toEqual([true, false]);
  });
});

describe('a list', () => {
  it('keeps the readable rows and counts the others', () => {
    // Act
    const read = feeList.parse({ body: [{ wilayaID: '16', home: '400', stopdesk: '250' }, { wilayaID: null }] });

    // Assert
    expect(read).toEqual({ rows: [{ wilayaID: 16, home: '400', stopdesk: '250' }], unreadable: 1 });
  });

  it('keeps a wilaya whose desk price is left out', () => {
    // Act
    const read = feeList.parse({ body: [{ wilayaID: '16', home: '400' }] });

    // Assert
    expect(read).toEqual({ rows: [{ wilayaID: 16, home: '400' }], unreadable: 0 });
  });

  it('is none when no row can be read, but may be empty', () => {
    // Act
    const read = [{ body: [{ wilayaID: null }] }, { body: [] }].map((body) => feeList.safeParse(body).success);

    // Assert
    expect(read).toEqual([false, true]);
  });
});

describe('the answer to a cancel', () => {
  it('is unreadable without success or without the new status', () => {
    // Arrange
    const whole = { success: true, tracking: 'L-1', new_statue: { label: 'Annulée' } };

    // Act
    const read = [whole, { ...whole, success: false }, { success: true }].map(
      (body) => statusChange.safeParse(body).success,
    );

    // Assert
    expect(read).toEqual([true, false, false]);
  });
});
