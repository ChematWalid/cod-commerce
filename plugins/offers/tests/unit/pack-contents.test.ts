import { MAX_ORDER_PACKED_PRODUCTS, MAX_ORDER_UNITS, type PackedUnits } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { orderSizeProblemOf, packProblemOf, packProblemsOf } from '../../domain/pack-contents';
import type { PackPosition, PacksByVariant } from '../../domain/ports/pack-options.port';

const RED = '31';
const BLUE = '32';
const CAP = '41';

const pinned = (variantId: string, productId = 'shirt', quantity = 1): PackPosition => ({
  productId,
  quantity,
  isOpen: false,
  choices: [{ variantId }],
});
const openShirt = (quantity = 1): PackPosition => ({
  productId: 'shirt',
  quantity,
  isOpen: true,
  choices: [{ variantId: RED }, { variantId: BLUE }],
});
const units = (...entries: readonly (readonly [string, number])[]): readonly PackedUnits[] =>
  entries.map(([variantId, quantity]) => ({ variantId, quantity }));

describe('packProblemOf', () => {
  it.each([
    ['one pinned and one open place', [openShirt(), pinned(CAP, 'cap', 2)], units([RED, 1], [CAP, 2])],
    ['a pinned red shirt and red picked too', [pinned(RED), openShirt()], units([RED, 2])],
    ['a pinned red shirt and blue picked', [pinned(RED), openShirt()], units([RED, 1], [BLUE, 1])],
    ['the open place listed before the pinned one', [openShirt(), pinned(RED)], units([RED, 1], [BLUE, 1])],
    ['only pinned places', [pinned(RED), pinned(CAP, 'cap')], units([RED, 1], [CAP, 1])],
  ])('finds none when every place is filled exactly: %s', (_name, positions, contents) => {
    expect(packProblemOf(positions, contents)).toBeNull();
  });

  it.each([
    ['nothing is said and there is a choice', [openShirt(), pinned(CAP, 'cap')], null],
    ['an open place is missing', [openShirt(), pinned(CAP, 'cap')], units([CAP, 1])],
    ['a place of two shirts has one', [openShirt(2)], units([RED, 1])],
    ['only the pinned one of two shirts is there', [pinned(RED), openShirt()], units([RED, 1])],
  ])('asks for a choice when %s', (_name, positions, contents) => {
    expect(packProblemOf(positions, contents)).toBe('choice-needed');
  });

  it.each([
    ['nothing is said and nothing is open', [pinned(RED)], null],
    ['a unit too many is packed', [openShirt()], units([RED, 2])],
    ['a variant too many is packed', [openShirt()], units([RED, 1], [BLUE, 1])],
    ['a product too many is packed', [openShirt()], units([RED, 1], [CAP, 1])],
    ['a pinned unit is missing', [openShirt(), pinned(CAP, 'cap', 2)], units([RED, 1], [CAP, 1])],
    ['the pinned variant is another one now', [pinned(BLUE), openShirt()], units([RED, 2])],
    ['one product is short and another too many', [openShirt(2), pinned(CAP, 'cap')], units([RED, 1], [CAP, 2])],
    ['three shirts fill a place of two', [openShirt(2)], units([RED, 2], [BLUE, 1])],
    ['a variant nobody offers is packed', [openShirt()], units(['99', 1])],
  ])('says the pack changed when %s', (_name, positions, contents) => {
    expect(packProblemOf(positions, contents)).toBe('pack-changed');
  });

  it.each([
    ['both red', units([RED, 2])],
    ['both blue', units([BLUE, 2])],
    ['one of each', units([RED, 1], [BLUE, 1])],
  ])('lets the buyer fill a place of two shirts with any split of its choices: %s', (_name, contents) => {
    expect(packProblemOf([openShirt(2)], contents)).toBeNull();
  });

  it('lets the buyer fill a place of twelve socks with twelve sizes', () => {
    const sizes = Array.from({ length: 12 }, (_, index) => ({ variantId: String(index + 1) }));
    const socks: PackPosition = { productId: 'sock', quantity: 12, isOpen: true, choices: sizes };

    expect(packProblemOf([socks], units(...sizes.map(({ variantId }) => [variantId, 1] as const)))).toBeNull();
  });

  it('does not let the buyer split the shirts of a pack sold by size, whose size pins the variant', () => {
    const twoInRed = [pinned(RED, 'shirt', 2)];

    expect(packProblemOf(twoInRed, units([RED, 2]))).toBeNull();
    expect(packProblemOf(twoInRed, units([RED, 1], [BLUE, 1]))).toBe('pack-changed');
  });

  it('is not available when the pack cannot be packed, whatever was picked', () => {
    expect([packProblemOf([], null), packProblemOf([], units([RED, 1]))]).toEqual(['not-available', 'not-available']);
  });

  it('refuses contents on a product that is no pack, and none is right there', () => {
    expect(packProblemOf(undefined, units([RED, 1]))).toBe('pack-changed');
    expect(packProblemOf(undefined, null)).toBeNull();
  });
});

describe('packProblemsOf', () => {
  it('refuses an order too large before it reads what is in any pack', () => {
    const packs = {
      get: () => {
        throw new Error('a pack was read');
      },
    } as unknown as PacksByVariant;
    const lines = [{ variantId: '90', quantity: 51, contents: units([RED, 99]), line: 0 }];

    expect(packProblemsOf({ lines, packs, accepted: [], liveAcceptedIds: new Set(), isKept: () => false })).toEqual([
      { variantId: '90', reason: 'too-many-units', line: 0 },
    ]);
  });

  it('names a pack once per line that is wrong', () => {
    const packs: PacksByVariant = new Map([['90', []]]);
    const lines = [0, 1].map((line) => ({ variantId: '90', quantity: 1, contents: null, line }));

    expect(packProblemsOf({ lines, packs, accepted: [], liveAcceptedIds: new Set(), isKept: () => false })).toEqual([
      { variantId: '90', reason: 'not-available', line: 0 },
      { variantId: '90', reason: 'not-available', line: 1 },
    ]);
  });
});

describe('orderSizeProblemOf', () => {
  const plain = (variantId: string, quantity: number) => ({ variantId, quantity, contents: null });

  it('lets an order of exactly the most units pass', () => {
    expect(orderSizeProblemOf([plain('7', MAX_ORDER_UNITS - 2), plain('8', 2)])).toBeNull();
  });

  it('names the line that crosses the most units, a plain one too', () => {
    const lines = [plain('7', MAX_ORDER_UNITS), plain('8', 1), plain('9', 1)];

    expect(orderSizeProblemOf(lines)).toEqual({ variantId: '8', reason: 'too-many-units' });
  });

  it('counts a pack and every product in it, as often as the pack is ordered', () => {
    const packs = { variantId: '90', quantity: 1_000, contents: units([RED, 2], [CAP, 1]) };

    expect(orderSizeProblemOf([packs, plain('7', MAX_ORDER_UNITS - 4_000)])).toBeNull();
    expect(orderSizeProblemOf([packs, plain('7', MAX_ORDER_UNITS - 3_999)])?.reason).toBe('too-many-units');
  });

  describe('of the products in the packs', () => {
    const PER_LINE = 10;
    const FULL = MAX_ORDER_PACKED_PRODUCTS / PER_LINE;
    const packed = (pack: number) => ({
      variantId: String(900 + pack),
      quantity: 2,
      contents: units(...Array.from({ length: PER_LINE }, (_, index) => [String(index + 1), 1] as const)),
    });
    const full = Array.from({ length: FULL }, (_, index) => packed(index));

    it('lets the packs hold exactly the most, a pack ordered many times counted once', () => {
      expect(orderSizeProblemOf(full)).toBeNull();
    });

    it('counts equal lines once', () => {
      expect(orderSizeProblemOf([...full, ...full])).toBeNull();
    });

    it('names the pack that crosses the most', () => {
      expect(orderSizeProblemOf([...full, packed(FULL), packed(FULL + 1)])).toEqual({
        variantId: String(900 + FULL),
        reason: 'too-many-products',
      });
    });

    it('refuses equal lines sent again and again, which would outgrow the request that orders them', () => {
      expect(orderSizeProblemOf([...full, ...full, packed(0)])).toEqual({
        variantId: '900',
        reason: 'too-many-products',
      });
    });
  });
});
