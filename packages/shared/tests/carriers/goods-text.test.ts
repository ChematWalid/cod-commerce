import { describe, expect, it } from 'vitest';
import { goodsTextWithin } from '../../src/carriers/goods-text';

const cut = (text: string, max: number): string => text.slice(0, max);
const within = (max: number) => ({ max, joiner: ', ', cut });
const goods = (count: number, label: string, quantity = 12) =>
  Array.from({ length: count }, (_, index) => ({ label: `${label} ${String(index)}`, quantity }));

describe('goodsTextWithin', () => {
  it('writes every product when they fit, up to the last character', () => {
    const items = [
      { label: 'Cap', quantity: 2 },
      { label: 'Shirt', quantity: 12 },
    ];

    expect(goodsTextWithin(items, within(17))).toBe('Cap x2, Shirt x12');
    expect(goodsTextWithin(items, within(16))).toBe('Cap x2, +1');
  });

  it.each([10, 15, 40])('leaves out whole products of %i and counts them, never cutting a quantity', (count) => {
    const text = goodsTextWithin(goods(count, 'Cotton shirt with long sleeves'), within(100));

    const entries = text.split(', ');
    expect(text.length).toBeLessThanOrEqual(100);
    expect(entries.slice(0, -1).every((entry) => /^Cotton shirt with long sleeves \d+ x12$/.test(entry))).toBe(true);
    expect(entries.at(-1)).toBe(`+${String(count - entries.length + 1)}`);
  });

  it('cuts a name longer than the limit, and keeps its quantity and the count of the others', () => {
    const long = { label: 'n'.repeat(300), quantity: 12 };

    expect(goodsTextWithin([long], within(20))).toBe(`${'n'.repeat(16)} x12`);
    expect(goodsTextWithin([long, long, long], within(20))).toBe(`${'n'.repeat(12)} x12, +2`);
  });

  it('writes nothing where not even a quantity fits, and for no products', () => {
    expect(goodsTextWithin(goods(3, 'Cap'), within(5))).toBe('');
    expect(goodsTextWithin([], within(20))).toBe('');
  });
});
