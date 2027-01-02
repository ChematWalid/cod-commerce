import {
  INVENTORY_ERROR_CODES,
  type LocationView,
  type MissingUnitsView,
  settleMissingBodySchema,
  urlParamsOf,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { InventoryApiError } from '../../dashboard/model/errors';
import {
  carrierOf,
  kindOf,
  missingParamsOf,
  type MissingSearch,
  NO_FILTERS,
  parseMissingSearch,
} from '../../dashboard/model/missing-search';
import { daysSince, settleOfferOf, showsSettling, showsValues } from '../../dashboard/model/missing-view';
import {
  asksLocation,
  FIRST_SETTLE_FORM,
  outcomesOf,
  settleBodyOf,
  settleErrorsOf,
  shownUnitsOf,
  unitsToSettle,
} from '../../dashboard/model/settle-form';
import { withChange } from '../../dashboard/model/url-state';

const CARRIER = '9007199254740897';

describe('the address of the missing page', () => {
  it('reads a shared link and drops what it cannot read', () => {
    const raw = { kind: 'written-off', carrier: CARRIER, stores: 'all', after: 'c', view: 'x' };

    expect(parseMissingSearch(raw)).toEqual({ kind: 'written-off', carrier: CARRIER, stores: 'all', after: 'c' });
    expect(parseMissingSearch({ kind: 'lost', carrier: 'Yalidine', stores: 'some' })).toEqual({});
  });

  it('asks for every store without naming one, so that archived ones are in it too', () => {
    expect(missingParamsOf({ stores: 'all' }, '1')['storeIds']).toBeUndefined();
    expect(missingParamsOf({}, '1')['storeIds']).toBe('1');
  });

  it('asks for what is missing unless the link says written off', () => {
    expect([kindOf({}), kindOf({ kind: 'written-off' })]).toEqual(['missing', 'written-off']);
    expect(missingParamsOf({ before: 'c' }, '1')).toEqual({
      kind: 'missing',
      before: 'c',
      storeIds: '1',
    });
  });

  it('can ask for the units no delivery company brought', () => {
    const { carrier } = parseMissingSearch({ carrier: carrierOf(null) });

    expect(missingParamsOf({ carrier }, '1')).toEqual({ kind: 'missing', carrierAccountId: 'none', storeIds: '1' });
    expect(carrierOf({ id: CARRIER, name: 'none' })).toBe(CARRIER);
  });

  it('goes back to the first page on another delivery company, and clearing keeps the kind and the stores', () => {
    const shown: MissingSearch = { kind: 'written-off', stores: 'all', carrier: '7', after: 'c' };

    expect(urlParamsOf(withChange(shown, { carrier: '8' }))).toEqual({ ...shown, carrier: '8', after: undefined });
    expect(urlParamsOf(withChange(shown, NO_FILTERS))).toEqual({ kind: 'written-off', stores: 'all' });
  });
});

describe('the missing units', () => {
  const now = Date.parse('2026-12-29T12:00:00Z');

  it.each([
    ['2026-12-28T12:00:01Z', 0],
    ['2026-12-28T12:00:00Z', 1],
    ['2026-12-17T11:00:00Z', 12],
    ['2026-12-29T12:00:05Z', 0],
  ])('counts whole days only: since %s is %i', (since, days) => {
    expect(daysSince(since, now)).toBe(days);
  });

  it('shows what they are worth only when the server says it, a missing price included', () => {
    const row = { id: '1', units: 1 } as MissingUnitsView;

    expect([showsValues([]), showsValues([row]), showsValues([row, { ...row, value: null }])]).toEqual([
      ...[false, false, true],
    ]);
  });
});

describe('what a member can do with a row', () => {
  const settles = new Set(['inventory.missing.settle']);
  const looks = new Set(['inventory.missing.view']);
  const reach = {
    activeStoreId: '1',
    held: settles,
    heldElsewhere: new Map([
      ['2', settles],
      ['3', looks],
    ]),
  };
  const rowOf = (storeId: string, change: Partial<MissingUnitsView> = {}) => ({
    storeId,
    isStoreArchived: false,
    maySettle: true,
    ...change,
  });

  it('settles in the open store, and opens another one only where they may settle', () => {
    expect(['1', '2', '3'].map((storeId) => settleOfferOf(rowOf(storeId), reach))).toEqual(['here', 'switch', null]);
  });

  it('settles in an archived store, which nobody can open, only where they may', () => {
    const archived = [true, false].map((maySettle) => rowOf('4', { isStoreArchived: true, maySettle }));

    expect(archived.map((row) => settleOfferOf(row, reach))).toEqual(['here', null]);
  });

  it('is nothing for a member who may only look, in any store', () => {
    const looking = { activeStoreId: '1', held: looks, heldElsewhere: new Map([['2', looks]]) };

    const rows = ['1', '2'].map((storeId) => rowOf(storeId, { maySettle: false }));

    expect(rows.map((row) => settleOfferOf(row, looking))).toEqual([null, null]);
  });

  it('gives the list no actions column when no row can be settled', () => {
    expect([showsSettling([rowOf('3')], reach), showsSettling([rowOf('3'), rowOf('2')], reach)]).toEqual([false, true]);
  });
});

describe('settling missing units', () => {
  const open = { from: 'missing', units: 3, isStoreArchived: false } as const;
  const found = { ...FIRST_SETTLE_FORM, outcome: 'restock' } as const;

  it('offers to write off what is missing, never what is written off already', () => {
    expect(outcomesOf('missing')).toEqual(['restock', 'damaged', 'written-off']);
    expect(outcomesOf('written-off')).toEqual(['restock', 'damaged']);
  });

  it('settles every open unit unless told otherwise, and names the count the member saw', () => {
    const all = { from: 'missing', outcome: 'restock', quantity: 3, seen: 3 };

    expect(settleBodyOf(found, open)).toEqual(all);
    expect(settleBodyOf({ ...found, units: '١', note: ' Found in the van ' }, open)).toEqual({
      ...all,
      quantity: 1,
      note: 'Found in the van',
    });
  });

  it('puts found units where the parcel left from unless a location is picked', () => {
    const shop = { id: '9007199254740881', name: 'Shop' } as LocationView;

    expect(settleBodyOf(found, open)).not.toHaveProperty('locationId');
    expect(settleBodyOf(found, open, shop)).toMatchObject({ outcome: 'restock', locationId: shop.id });
  });

  it('asks for no location and sends none for units that are not found, though one was picked before', () => {
    const shop = { id: '9007199254740881', name: 'Shop' } as LocationView;
    const others = (['damaged', 'written-off'] as const).map((outcome) => ({ ...found, outcome }));

    const asked = [found, FIRST_SETTLE_FORM, ...others].map((form) => asksLocation(form, open));

    expect(asked).toEqual([true, false, false, false]);
    for (const form of others) {
      const body = settleBodyOf(form, open, shop);
      expect(body?.outcome).toBe(form.outcome);
      expect(body).not.toHaveProperty('locationId');
    }
  });

  it('leaves found units of an archived store where the parcel left from', () => {
    const shop = { id: '9007199254740881', name: 'Shop' } as LocationView;
    const archived = { ...open, isStoreArchived: true };

    expect(asksLocation(found, archived)).toBe(false);
    expect(settleBodyOf(found, archived, shop)).not.toHaveProperty('locationId');
  });

  it('follows a new count until a number is typed, which it keeps', () => {
    const fewer = { ...open, units: 2 };

    expect([shownUnitsOf(found, fewer), shownUnitsOf({ ...found, units: '1' }, fewer)]).toEqual(['2', '1']);
    expect(settleErrorsOf({ ...found, units: '3' }, fewer).units).toBe('inventory.settle-too-many');
  });

  it('asks what happened and for a number it can read', () => {
    expect(settleErrorsOf({ ...FIRST_SETTLE_FORM, units: '1.5' }, open)).toEqual({
      outcome: 'inventory.settle-choose',
      units: 'inventory.units-needed',
    });
    expect(['0', '', '4'].map((units) => settleBodyOf({ ...found, units }, open))).toEqual([null, null, null]);
    expect(settleErrorsOf(found, open)).toEqual({});
  });

  it('has nothing to complain about in what the API takes, and the other way round', () => {
    const typed = ['', '0', '1', '3', '4', 'x', '1.000'].map((units) => ({ ...found, units }));

    for (const form of typed) {
      const body = settleBodyOf(form, open);
      expect(settleErrorsOf(form, open).units === undefined).toBe(body !== null);
      if (body !== null) expect(settleMissingBodySchema.parse(body)).toEqual(body);
    }
  });

  it('takes the new count from the list only once the server says it changed', () => {
    const { MISSING_CHANGED, CONFLICT } = INVENTORY_ERROR_CODES;
    const changed = new InventoryApiError(409, MISSING_CHANGED);

    expect(unitsToSettle({ seen: 3, listed: 2 }, changed)).toBe(2);
    expect(unitsToSettle({ seen: 3, listed: undefined }, changed)).toBeUndefined();
    expect(unitsToSettle({ seen: 3, listed: 2 }, new InventoryApiError(409, CONFLICT))).toBe(3);
  });

  it('repeats the same request after an answer that never came, though the list shows fewer by then', () => {
    const noAnswer = Object.assign(new Error('timeout'), { name: 'TimeoutError' });
    const one = { ...found, units: '1' };
    const bodyWith = (error: unknown, listed: number) =>
      settleBodyOf(one, { ...open, units: unitsToSettle({ seen: 3, listed }, error) ?? 0 });

    expect(bodyWith(noAnswer, 2)).toEqual(bodyWith(null, 3));
  });
});
