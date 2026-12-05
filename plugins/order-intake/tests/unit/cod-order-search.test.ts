import { orderListQuerySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { listFilterOf } from '../../domain/cod-order-list-filter';
import { orderSearchOf } from '../../domain/cod-order-search';

describe('the order list search (P4.S2 Task 3)', () => {
  it('reads a number typed with its hash as that exact order number, padded', () => {
    // Arrange, Act
    const search = orderSearchOf('#12');

    // Assert
    expect(search).toEqual({ kind: 'orderNumber', orderNumber: '#00000012' });
  });

  it('reads a buyer phone in any spelling as its exact E.164 number', () => {
    // Arrange, Act
    const spellings = ['0555 12 34 56', '+213555123456', '٠٥٥٥١٢٣٤٥٦'].map(orderSearchOf);

    // Assert
    for (const search of spellings) expect(search).toEqual({ kind: 'phone', phoneE164: '+213555123456' });
  });

  it('reads anything else as words in search normal form, the article stripped from long words', () => {
    // Arrange, Act
    const digits = orderSearchOf('555123456');
    const words = orderSearchOf('القفطان  Brodé');

    // Assert
    expect(digits).toEqual({ kind: 'words', words: ['555123456'] });
    expect(words).toEqual({ kind: 'words', words: ['قفطان', 'brode'] });
  });

  it('carries the search of `q` in the list filter, and none without it', () => {
    // Arrange, Act
    const searched = listFilterOf(orderListQuerySchema.parse({ q: '#7' }), { now: new Date() });
    const plain = listFilterOf(orderListQuerySchema.parse({}), { now: new Date() });

    // Assert
    expect(searched.search).toEqual({ kind: 'orderNumber', orderNumber: '#00000007' });
    expect(plain.search).toBeUndefined();
  });
});
