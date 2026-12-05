import { describe, expect, it } from 'vitest';
import { bulkActionLabelOf, rowBucketOf, searchKindOf } from '../../domain/order-signals';

describe('the signal labels', () => {
  it.each([
    [undefined, 'none'],
    ['#7', 'exact'],
    ['# 7', 'exact'],
    ['0555 12 34 56', 'exact'],
    ['Benali', 'fuzzy'],
  ] as const)('reads the search %s as %s', (q, expected) => {
    // Assert
    expect(searchKindOf(q)).toBe(expected);
  });

  it.each([
    ['pending', 'pending'],
    ['confirmed', 'confirmed'],
    ['canceled', 'canceled'],
    ['delivered', 'custom'],
    ['Call back', 'custom'],
  ] as const)('labels the status %s as %s', (status, expected) => {
    // Assert
    expect(bulkActionLabelOf(status)).toBe(expected);
  });

  it.each([
    [0, '<=100'],
    [100, '<=100'],
    [101, '<=500'],
    [5000, '<=5000'],
    [20_000, '<=20000'],
    [20_001, '>20000'],
  ])('puts %i rows in the bucket %s', (rows, bucket) => {
    // Assert
    expect(rowBucketOf(rows)).toBe(bucket);
  });
});
