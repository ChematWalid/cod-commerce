import { describe, expect, it } from 'vitest';
import { goodsMoveOf } from '../../domain/goods-move';

describe('goodsMoveOf', () => {
  it.each([
    ['Pending', 'Shipped'],
    ['Pending', 'Delivered'],
  ])('says the goods left when a fulfilment goes %s to %s', (from, to) => {
    expect(goodsMoveOf(from, to)).toBe('left');
  });

  it.each([
    ['Shipped', 'Cancelled'],
    ['Delivered', 'Cancelled'],
  ])('says the goods are back when a fulfilment goes %s to %s', (from, to) => {
    expect(goodsMoveOf(from, to)).toBe('back');
  });

  it.each([
    ['Created', 'Pending'],
    ['Pending', 'Cancelled'],
    ['Shipped', 'Delivered'],
  ])('says nothing when a fulfilment goes %s to %s', (from, to) => {
    expect(goodsMoveOf(from, to)).toBeNull();
  });
});
