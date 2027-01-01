import { describe, expect, it } from 'vitest';
import { code128B } from '../../domain/labels/code128';
import { fitText, type FittedLine } from '../../domain/labels/fit-text';
import { keptItemsOf, labelTextsOf, moreItemsOf, moreTextOf, type ParcelLabel } from '../../domain/labels/label-model';
import { directionOf, type FontCoverage, visualRuns } from '../../domain/labels/visual-runs';

/** The two font files, roughly: no script is in both. */
const covers: FontCoverage = (font, character) =>
  font === 'arabic' ? /[\u0600-\u06ff]/.test(character) : /[ -~\u00a0-\u00ff…]/.test(character);
const seen = (text: string) => visualRuns(text, directionOf(text), covers).map((run) => run.text);

describe('code128B', () => {
  it('writes start B, the characters, the weighted checksum and stop', () => {
    // Act
    const bars = code128B('00000001').join('');

    // Assert: 104 + 16·(1+…+7) + 17·8 = 688, and 688 mod 103 = 70, drawn 112412.
    expect(bars).toBe(['211214', '123122'.repeat(7), '123221', '112412', '2331112'].join(''));
  });

  it('refuses what set B cannot write, without quoting it', () => {
    expect(() => code128B('é1')).toThrow(/^Code 128 B writes printable ASCII only$/);
  });
});

describe('visualRuns', () => {
  it.each([
    ['محمد بن عمر', ['عمر', ' ', 'بن', ' ', 'محمد']],
    ['شارع 12 Bd Khemisti', ['Bd Khemisti', ' ', '12', ' ', 'شارع']],
    ['حي (ب) 12/أ', ['أ', '/', '12', ' (', 'ب', ') ', 'حي']],
    ['١٢٣ شارع', ['شارع', ' ', '٣٢١']],
    ['Cité محمد 5', ['Cité ', '5', ' ', 'محمد']],
  ])('puts the runs of "%s" in the order they are seen', (text, runs) => {
    expect(seen(text)).toEqual(runs);
  });

  it('writes ? for a character no font has, and drops direction marks', () => {
    expect(seen('Ali 漢 🎁\u200e')).toEqual(['Ali ? ?']);
  });
});

describe('fitText', () => {
  const measure = (line: FittedLine, size: number) => line.text.length * size;

  it('keeps the size of a text that fits, and wraps at spaces', () => {
    expect(fitText('aa bb cc', { width: 50, height: 30, size: 10, minSize: 5 }, measure)).toEqual({
      size: 10,
      lines: [
        { text: 'aa bb', direction: 'ltr' },
        { text: 'cc', direction: 'ltr' },
      ],
    });
  });

  it('shrinks a longer text, and at the smallest size cuts it with a mark', () => {
    // Act
    const shrunk = fitText('aaaaaaaa', { width: 50, height: 14, size: 10, minSize: 5 }, measure);
    const cut = fitText('a'.repeat(40), { width: 50, height: 14, size: 10, minSize: 5 }, measure);

    // Assert
    expect([shrunk.size, shrunk.lines.map(({ text }) => text)]).toEqual([6, ['aaaaaaaa']]);
    expect(cut.lines.map(({ text }) => text)).toEqual(['aaaaaaaaaa', 'aaaaaaa[…]']);
  });

  it('asks for few widths, however long the text', () => {
    // Arrange
    let asked = 0;
    const counting = (line: FittedLine, size: number) => {
      asked += line.text.length;
      return measure(line, size);
    };
    const box = { width: 1000, height: 60, size: 10, minSize: 5 };

    // Act
    const words = fitText('كلمة '.repeat(20_000), box, counting);
    const oneWord = fitText('ك'.repeat(100_000), box, counting);

    // Assert: measuring a line costs its length; the text's own length must not matter.
    expect([words, oneWord].map(({ lines }) => lines.at(-1)?.text.endsWith('[…]'))).toEqual([true, true]);
    expect(asked).toBeLessThan(600_000);
  });

  it('replaces the items it cannot show with a line saying how many are missing', () => {
    // Arrange
    const box = { width: 200, height: 41, size: 10, minSize: 10 };
    const list = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'].join('\n');

    // Act
    const { lines } = fitText(list, box, measure, (hidden) => `+ ${String(hidden)}`);

    // Assert: three lines of room, two items and the count of the other five.
    expect(lines.map(({ text }) => text)).toEqual(['one', 'two', '+ 5']);
  });

  it('keeps the start of an item too long by itself, marked cut, and still counts the rest', () => {
    const box = { width: 50, height: 28, size: 10, minSize: 10 };

    const { lines } = fitText(`${'a'.repeat(40)}\nb\nc`, box, measure, (hidden) => `+ ${String(hidden)}`);

    expect(lines.map(({ text }) => text)).toEqual(['aa[…]', '+ 2']);
  });
});

describe('moreTextOf', () => {
  it.each([
    [1, '+ 1 autre / + 1 أخرى'],
    [5, '+ 5 autres / + 5 أخرى'],
  ])('says %i items are not listed, in both languages', (count, line) => {
    expect(moreTextOf(count)).toBe(line);
  });
});

const PARCEL: Omit<ParcelLabel, 'items'> = {
  carrier: 'Private courier',
  orderNumber: '1001',
  orderedAt: new Date('2026-12-21T23:30:00Z'),
  trackingNumber: 'T1',
  recipient: 'Ali',
  phone: '0555000111',
  wilaya: '09 Blida',
  commune: 'Boufarik',
  address: null,
  collect: 4500,
  openingAllowed: false,
};

describe('the goods on a label printed again (D6616)', () => {
  const shirts = { label: 'Shirt', quantity: 2 };
  const caps = { label: 'Cap', quantity: 4 };
  const pack = { label: 'Summer pack', quantity: 2 };

  it('are the ordered ones while nothing was refused', () => {
    const items = [
      { ...pack, components: [shirts, caps] },
      { label: 'Watch', quantity: 3, components: [] },
    ];

    expect(keptItemsOf(items)).toEqual(items);
  });

  it('are the kept units, without a line the buyer refused whole', () => {
    const items = [
      { label: 'Watch', quantity: 3, refusedQuantity: 1, components: [] },
      { label: 'Ring', quantity: 1, refusedQuantity: 1, components: [] },
    ];

    expect(keptItemsOf(items)).toEqual([{ label: 'Watch', quantity: 2, components: [] }]);
  });

  it('are the products kept of a pack that was opened, not the pack', () => {
    const components = [
      { ...shirts, refusedQuantity: 2 },
      { ...caps, refusedQuantity: 1 },
    ];

    expect(keptItemsOf([{ ...pack, components }])).toEqual([{ label: 'Cap', quantity: 3, components: [] }]);
  });
});

describe('labelTextsOf', () => {
  const packsOf = (quantity: number): ParcelLabel => ({
    ...PARCEL,
    items: [
      {
        label: 'Summer pack',
        quantity,
        components: [
          { label: 'Shirt\n M', quantity: 2 * quantity },
          { label: null, quantity },
        ],
      },
      { label: 'Montre', quantity: 2, components: [] },
    ],
  });

  it.each([
    [1, '1 × Summer pack'],
    [2, '2 × Summer pack (par pack / لكل حزمة)'],
  ])('lists what ONE pack holds under the name of the pack, and says so for more than one: %i', (quantity, heading) => {
    const { items } = labelTextsOf(packsOf(quantity));

    expect(items.split('\n')).toEqual([heading, '- 2 × Shirt M', '- 1 × Article', '2 × Montre']);
  });

  it.each([
    [1, '+ 1 autre'],
    [2, '+ 2 autres'],
    [3, '+ 3 autres'],
    [4, '+ 3 autres'],
  ])('counts the products in the last %i lines, not the name of their pack', (hiddenLines, text) => {
    expect(moreItemsOf(packsOf(2), hiddenLines)).toContain(text);
  });

  it('dates an order placed at 00:30 in Algiers that day, and names an item the store no longer has', () => {
    // Act
    const texts = labelTextsOf({
      ...PARCEL,
      items: [
        { label: 'Montre', quantity: 2, components: [] },
        { label: null, quantity: 1, components: [] },
      ],
    });

    // Assert
    expect(texts).toMatchObject({ date: '2026-12-22', address: '-', items: '2 × Montre\n1 × Article' });
    expect(texts.collect.replace(/\s/g, ' ')).toBe('4 500 DA');
    expect(texts.opening).toContain('Non autorisée');
  });
});
