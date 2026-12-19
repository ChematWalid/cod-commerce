import { describe, expect, it } from 'vitest';
import { clearOf, valueNamerOf } from '../../dashboard/model/filter-value-names';
import { activeFilterCount, assigneeOptionsOf, filterChipsOf, removalOf } from '../../dashboard/model/order-filters';
import { withListChange } from '../../dashboard/model/order-list-search';

const namer = (field: string, value: string): string => `${field}:${value}`;

describe('filterChipsOf', () => {
  it('has no chip for the tab, the search, the date preset or the page', () => {
    const query = { tab: 'all', q: 'amine', datePreset: '7d', after: 'c', limit: 20 } as const;

    expect(filterChipsOf(query, namer)).toEqual([]);
  });

  it('words each value through the namer and joins a list', () => {
    const chips = filterChipsOf({ wilayaCodes: ['16', '31'], deliveryType: 'home' }, namer);

    expect(chips.map(({ id, value }) => [id, value])).toEqual([
      ['wilayaCodes', 'wilayaCodes:16, wilayaCodes:31'],
      ['deliveryType', 'deliveryType:home'],
    ]);
  });

  it('makes one chip of the item count bounds, and reads a half range', () => {
    expect(filterChipsOf({ itemCountMin: 2, itemCountMax: 5 }, namer)[0]?.value).toBe('2–5');
    expect(filterChipsOf({ itemCountMin: 2 }, namer)[0]?.value).toBe('2+');
    expect(filterChipsOf({ itemCountMax: 3 }, namer)[0]?.value).toBe('≤3');
  });

  it('keeps a false discount flag: "no discount" is a filter', () => {
    expect(filterChipsOf({ hasDiscount: false }, namer)[0]?.value).toBe('hasDiscount:false');
  });
});

describe('removing a chip', () => {
  it('unsets every field the chip stands for, and returns to the first page', () => {
    const query = { tab: 'all', itemCountMin: 2, itemCountMax: 5, q: 'x', after: 'c' } as const;
    const [chip] = filterChipsOf(query, namer);

    const next = withListChange(query, removalOf(chip as NonNullable<typeof chip>));

    expect(next).toEqual({ tab: 'all', q: 'x' });
  });

  it('counts the panel filters, not the search or the date preset', () => {
    expect(activeFilterCount({ q: 'x', datePreset: '30d', statuses: ['pending'], promoCode: 'SALE' })).toBe(2);
  });
});

describe('assigneeOptionsOf', () => {
  it('offers Me and Unassigned alone when the team cannot be read', () => {
    expect(assigneeOptionsOf(undefined).map((option) => option.value)).toEqual(['me', 'none']);
  });

  it('adds the members who have signed in, by name or else by email', () => {
    const options = assigneeOptionsOf([
      { administratorId: '9', name: 'Sara', email: 's@x.dz' },
      { administratorId: '10', name: null, email: 'k@x.dz' },
      { administratorId: null, name: 'Invited', email: 'i@x.dz' },
    ]);

    expect(options.slice(2).map(({ value, name }) => [value, name])).toEqual([
      ['9', 'Sara'],
      ['10', 'k@x.dz'],
    ]);
  });
});

describe('valueNamerOf', () => {
  const sources = {
    text: (id: string) => `T(${id})`,
    customStatuses: new Map([['7', 'No answer']]),
    wilayas: new Map([['16', 'Alger']]),
    offers: [{ id: '3', title: 'Summer' }],
    members: [{ administratorId: '9', name: 'Sara', email: 's@x.dz' }],
    productTitle: 'Shoes',
  };
  const nameOf = valueNamerOf(sources);

  it('words built-in choices from the catalogue and the rest from their source', () => {
    expect(nameOf('statuses', 'pending')).toBe('T(order-ops.status-pending)');
    expect(nameOf('assignee', 'me')).toBe('T(order-ops.assignee-me)');
    expect(nameOf('assignee', '9')).toBe('Sara');
    expect(nameOf('customStatusId', '7')).toBe('No answer');
    expect(nameOf('wilayaCodes', '16')).toBe('Alger');
    expect(nameOf('offerId', '3')).toBe('Summer');
    expect(nameOf('productId', '5')).toBe('Shoes');
  });

  it('shows the value as it is when no source can name it', () => {
    const bare = valueNamerOf({ ...sources, offers: undefined, members: undefined, productTitle: undefined });

    expect(bare('offerId', '3')).toBe('3');
    expect(bare('assignee', '9')).toBe('9');
    expect(bare('promoCode', 'SALE')).toBe('SALE');
  });

  it('clears every chip but keeps the search and the tab', () => {
    const query = { tab: 'ready', q: 'amine', deliveryType: 'home', hasDiscount: true } as const;

    const next = withListChange(query, clearOf(filterChipsOf(query, namer)));

    expect(next).toEqual({ tab: 'ready', q: 'amine' });
  });
});
