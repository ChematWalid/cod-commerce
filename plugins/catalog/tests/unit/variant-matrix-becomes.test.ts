import { describe, expect, it } from 'vitest';
import { InvalidCatalogInputError, OptionTakenError } from '../../domain/errors';
import { type MatrixInput, planVariantMatrix } from '../../domain/variant-matrix';

const sizes = (...values: string[]) => ({ name: 'Size', values });
const colours = (...values: string[]) => ({ name: 'Colour', values });
const live = (id: string, ...optionValues: string[]) => ({ id, optionValues, sku: `TS-${id}` });
const planOf = (overrides: Partial<MatrixInput>) =>
  planVariantMatrix({
    ...{ productName: 'Shirt', baseSku: 'TS', basePrice: 2500, groups: [], existingGroups: [], existing: [] },
    ...overrides,
  });

describe('an old option that becomes a new one', () => {
  it('is the same variant when a product without options gets sizes, and only the other sizes are new', () => {
    const plan = planOf({
      ...{ groups: [sizes('S', 'M', 'L')], existing: [live('1')], becomes: [{ id: '1', optionValues: ['s'] }] },
    });

    expect(plan.keep).toEqual([{ id: '1', name: 'Shirt - S', optionValues: ['S'], takesNewOptions: true }]);
    expect(plan.create.map(({ optionValues }) => optionValues)).toEqual([['M'], ['L']]);
    expect(plan.remove).toEqual([]);
  });

  it('is the same variant when its product loses its options', () => {
    const plan = planOf({
      ...{ existingGroups: ['Colour'], existing: [live('1', 'Red'), live('2', 'Blue')] },
      becomes: [{ id: '2', optionValues: [] }],
    });

    expect([plan.keep.map(({ id }) => id), plan.create, plan.remove]).toEqual([['2'], [], ['1']]);
  });

  it('can trade places with another one', () => {
    const plan = planOf({
      ...{ groups: [sizes('S', 'M')], existingGroups: ['Size'], existing: [live('1', 'S'), live('2', 'M')] },
      becomes: [
        { id: '1', optionValues: ['M'] },
        { id: '2', optionValues: ['S'] },
      ],
    });

    expect(plan.keep.map(({ id, optionValues }) => [id, ...optionValues])).toEqual([
      ['2', 'S'],
      ['1', 'M'],
    ]);
    expect(plan.remove).toEqual([]);
  });

  it.each<[string, Partial<MatrixInput>]>([
    [
      'two old ones become the same one',
      {
        becomes: [
          { id: '1', optionValues: ['Green'] },
          { id: '2', optionValues: ['green'] },
        ],
      },
    ],
    ['the new one is an option that stays', { becomes: [{ id: '1', optionValues: ['Blue'] }] }],
  ])('is refused when %s', (_case, { becomes = [] }) => {
    const existing = [live('1', 'Red'), live('2', 'Blue')];
    const plan = () => planOf({ groups: [colours('Blue', 'Green')], existingGroups: ['Colour'], existing, becomes });

    expect(plan).toThrow(OptionTakenError);
  });

  it.each([
    ['a value the product does not have', ['XXL']],
    ['too few values', []],
    ['too many values', ['S', 'Red']],
  ])('is refused with %s', (_case, optionValues) => {
    const plan = () => planOf({ groups: [sizes('S')], existing: [live('1')], becomes: [{ id: '1', optionValues }] });

    expect(plan).toThrow(InvalidCatalogInputError);
  });
});
