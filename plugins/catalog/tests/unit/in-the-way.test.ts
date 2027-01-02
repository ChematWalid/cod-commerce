import { CATALOG_ERROR_CODES as C, type OptionInTheWay } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  becomeQuestionOf,
  becomingOf,
  choiceOf,
  pagesToOpen,
  problemWith,
  stockRefusalOf,
  unitsWordsOf,
} from '../../dashboard/model/in-the-way';

const SHIRT: OptionInTheWay = {
  ...{ variantId: '4', name: 'Shirt - S' },
  units: [
    { kind: 'on-shelf', count: 38 },
    { kind: 'damaged', count: 2 },
    { kind: 'with-carrier', count: 1 },
  ],
};
const UNTOLD: OptionInTheWay = { ...SHIRT, units: [{ kind: 'on-shelf', count: null }] };

describe('a removal refused for stock', () => {
  it('is read from the answer with its options, and from no other answer', () => {
    const refused = { extensions: { code: C.OPTION_HAS_STOCK, inTheWay: [SHIRT] } };

    expect(stockRefusalOf(refused)).toEqual({ code: C.OPTION_HAS_STOCK, inTheWay: [SHIRT] });
    expect([stockRefusalOf({ extensions: { code: C.INVALID_INPUT } }), stockRefusalOf(new Error('offline'))]).toEqual([
      null,
      null,
    ]);
  });

  it('says how many units are where, or only that there is stock to who may not see the number', () => {
    expect(unitsWordsOf(SHIRT.units)).toEqual([
      { id: 'catalog.units-on-shelf', values: { count: 38 } },
      { id: 'catalog.units-damaged', values: { count: 2 } },
      { id: 'catalog.units-with-carrier', values: { count: 1 } },
    ]);
    expect(unitsWordsOf(UNTOLD.units)).toEqual([{ id: 'catalog.units-untold' }]);
  });

  it('opens each page where units are once, and none for who may not see the stock', () => {
    expect(pagesToOpen([SHIRT], 'Shirt')).toEqual([
      { labelId: 'catalog.open-stock', to: '/inventory', search: { q: 'Shirt' } },
      { labelId: 'catalog.open-shipments', to: '/tracking' },
      { labelId: 'catalog.open-missing', to: '/inventory/missing' },
    ]);
    expect(pagesToOpen([UNTOLD], 'Shirt')).toEqual([]);
  });
});

describe('what an old option is now', () => {
  const CAP: OptionInTheWay = { ...SHIRT, variantId: '5', name: 'Cap' };
  const refusalOf = (inTheWay: readonly OptionInTheWay[], combinations: string[][], areCounted = true) => ({
    ...{ code: C.OPTION_HAS_STOCK, inTheWay, newOptions: { combinations, areCounted } },
  });

  it('is asked only when there is a new option for each old one', () => {
    expect(becomeQuestionOf(refusalOf([SHIRT, CAP], [['S']]))).toBeNull();
    expect(becomeQuestionOf({ code: C.PRODUCT_HAS_STOCK, inTheWay: [SHIRT] })).toBeNull();
    expect(becomeQuestionOf(refusalOf([SHIRT], [['S']]))?.combinations).toEqual([['S']]);
  });

  it('says that the others start at 0 only for a counted product that gets others', () => {
    const says = [
      refusalOf([SHIRT], [['S'], ['M']]),
      refusalOf([SHIRT], [['S']]),
      refusalOf([SHIRT], [['S'], ['M']], false),
    ].map((refusal) => becomeQuestionOf(refusal)?.saysNewStartAtZero);

    expect(says).toEqual([true, false, false]);
  });

  it('says what a product takes only when it can lose its options', () => {
    const says = [[[]], [['S']]].map(
      (combinations) => becomeQuestionOf(refusalOf([SHIRT], combinations))?.canLoseItsOptions,
    );

    expect(says).toEqual([true, false]);
  });

  it('is sent once every old option has an answer of its own', () => {
    const question = becomeQuestionOf(refusalOf([SHIRT, CAP], [['S'], ['M']]));
    if (question === null) throw new Error('nothing is asked');

    const chosen = (shirt: string, cap?: string) =>
      new Map([['4', choiceOf([shirt])], ...(cap === undefined ? [] : [['5', choiceOf([cap])] as const])] as const);
    expect(problemWith(question, chosen('M'))).toBe('catalog.become-missing');
    expect(problemWith(question, chosen('M', 'M'))).toBe('catalog.become-twice');
    expect(problemWith(question, chosen('M', 'S'))).toBeNull();
    expect(becomingOf(question, chosen('M', 'S'))).toEqual([
      { variantId: '4', optionValues: ['M'] },
      { variantId: '5', optionValues: ['S'] },
    ]);
  });
  it('keeps the answer of an option when the next question has others and another order', () => {
    const chosen = new Map([['4', choiceOf(['40'])]]);
    const next = becomeQuestionOf(refusalOf([CAP, SHIRT], [['38'], ['40'], ['42']]));
    if (next === null) throw new Error('nothing is asked');

    expect(becomingOf(next, chosen)).toEqual([{ variantId: '4', optionValues: ['40'] }]);
    expect(problemWith(next, chosen)).toBe('catalog.become-missing');
  });

  it('says nothing of units for an option that has none left', () => {
    expect(unitsWordsOf([])).toEqual([]);
  });
});
