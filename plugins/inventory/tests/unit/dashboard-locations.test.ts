import type { LocationView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  actionsOf,
  atLocation,
  choicesAmong,
  chosenAmong,
  emptyForm,
  filterableAmong,
  formOf,
  hasActions,
  locationBodyOf,
  locationChangeOf,
  locationProblemsOf,
  pickedAmong,
  runConsolidate,
  shelfAt,
} from '../../dashboard/model/locations';
import { firstTransferOf, transferBodyOf } from '../../dashboard/model/transfer-form';

const location = (id: string, change: Partial<LocationView> = {}): LocationView => ({
  id,
  name: `L${id}`,
  kind: 'warehouse',
  wilayaCode: null,
  address: null,
  shipsFromHere: true,
  isDefault: false,
  holdsRest: false,
  isOpen: true,
  ...change,
});
const MAIN = location('1', { isDefault: true, holdsRest: true });
const SHOP = location('2');
const EVERY = { canManage: true, canMove: true };

describe('the location a member is asked for', () => {
  it('is none while the store has one open location', () => {
    expect(choicesAmong([MAIN, location('2', { isOpen: false })])).toEqual([]);
  });

  it('is among the open ones once there are two', () => {
    expect(choicesAmong([MAIN, SHOP, location('3', { isOpen: false })])).toEqual([MAIN, SHOP]);
  });
});

describe('a location nobody has to pick', () => {
  it('is none until one is picked, never the default one', () => {
    expect([pickedAmong([MAIN, SHOP], undefined), pickedAmong([MAIN, SHOP], SHOP.id)]).toEqual([undefined, SHOP]);
  });

  it('is none again once the picked one is no longer among the open ones', () => {
    const choices = choicesAmong([MAIN, location('2', { isOpen: false }), location('3')]);

    expect(pickedAmong(choices, '2')).toBeUndefined();
  });
});

describe('the locations movements can be narrowed to', () => {
  it('are the closed ones too, after the open ones', () => {
    const closed = location('2', { isOpen: false });

    expect(filterableAmong([closed, MAIN])).toEqual([MAIN, closed]);
  });

  it('are none in a store that only ever had one', () => {
    expect(filterableAmong([MAIN])).toEqual([]);
  });
});

describe('what can be done with a location', () => {
  it.each([
    ['the default one', MAIN, ['edit', 'consolidate']],
    ['another open one', SHOP, ['edit', 'default', 'consolidate', 'close']],
    ['one that does not ship', location('2', { shipsFromHere: false }), ['edit', 'consolidate', 'close']],
    ['a closed one', location('2', { isOpen: false }), ['edit', 'reopen']],
  ])('%s', (_case, one, actions) => {
    expect(actionsOf(one, [MAIN, one], EVERY)).toEqual(actions);
  });

  it('brings nothing together in a store with one open location', () => {
    expect(actionsOf(MAIN, [MAIN], EVERY)).toEqual(['edit']);
  });

  it('is only what the member may do', () => {
    const views = { canManage: false, canMove: false };
    const moves = { canManage: false, canMove: true };

    expect([actionsOf(SHOP, [MAIN, SHOP], views), actionsOf(SHOP, [MAIN, SHOP], moves)]).toEqual([[], ['consolidate']]);
  });

  it('gives the list no actions column when the member may do nothing on any location', () => {
    const views = { canManage: false, canMove: false };

    expect([hasActions([MAIN, SHOP], views), hasActions([MAIN, SHOP], EVERY)]).toEqual([false, true]);
  });
});

describe('the form of a location', () => {
  const typed = { ...emptyForm(), name: ' Depot ', address: ' ' };

  it('sends a clean body, with nothing as null', () => {
    expect(locationBodyOf(typed)).toEqual({
      name: 'Depot',
      kind: 'warehouse',
      wilayaCode: null,
      address: null,
      shipsFromHere: true,
    });
  });

  it('says a missing name at the name', () => {
    expect(locationProblemsOf({ ...typed, name: ' ' })).toEqual({ name: 'inventory.location-name-needed' });
    expect(locationBodyOf({ ...typed, name: ' ' })).toBeNull();
  });

  it('sends only what changed, and nothing when nothing did', () => {
    expect(locationChangeOf(SHOP, formOf(SHOP))).toBeNull();
    expect(locationChangeOf(SHOP, { ...formOf(SHOP), wilayaCode: '16' })).toEqual({ wilayaCode: '16' });
  });
});

describe('a transfer', () => {
  const places = [
    { locationId: '1', name: 'Main', quantity: 0 },
    { locationId: '2', name: 'Shop', quantity: 4 },
  ];

  it('starts from the location with the most units, to another', () => {
    expect(firstTransferOf(places)).toEqual({ fromId: '2', toId: '1', units: '' });
  });

  it('needs a whole number of units and two different locations', () => {
    const form = { fromId: '2', toId: '1', units: '3' };

    expect(transferBodyOf('41', form)).toEqual({
      variantId: '41',
      fromLocationId: '2',
      toLocationId: '1',
      quantity: 3,
    });
    expect(transferBodyOf('41', { ...form, units: '0' })).toBeNull();
    expect(transferBodyOf('41', { ...form, toId: '2' })).toBeNull();
  });
});

describe('bringing all stock together', () => {
  it('asks again until no product is left, telling how many are', async () => {
    const answers = [{ left: 7 }, { left: 2 }, { left: 0 }];
    const told: number[] = [];

    await runConsolidate(
      () => Promise.resolve(answers.shift() ?? { left: 0 }),
      (left) => told.push(left),
    );

    expect([told, answers]).toEqual([[7, 2, 0], []]);
  });
});

describe('the location stock is added to or adjusted at', () => {
  const item = {
    onHand: 9,
    places: [
      { locationId: MAIN.id, name: MAIN.name, quantity: 7 },
      { locationId: SHOP.id, name: SHOP.name, quantity: 2 },
    ],
  };

  it('is not asked in a one-location store: the total is shown and no location is sent', () => {
    const chosen = chosenAmong(choicesAmong([MAIN]), undefined);

    expect(chosen).toBeUndefined();
    expect(shelfAt({ onHand: 9 }, chosen)).toBe(9);
    expect(atLocation({ quantity: 1 }, chosen)).toEqual({ quantity: 1 });
  });

  it('starts at the default of a two-location store, with its units and its id', () => {
    const chosen = chosenAmong(choicesAmong([SHOP, MAIN]), undefined);

    expect(shelfAt(item, chosen)).toBe(7);
    expect(atLocation({ quantity: 1 }, chosen)).toEqual({ quantity: 1, locationId: MAIN.id });
  });

  it('follows the pick', () => {
    const chosen = chosenAmong(choicesAmong([MAIN, SHOP]), SHOP.id);

    expect(shelfAt(item, chosen)).toBe(2);
    expect(atLocation({ quantity: 1 }, chosen)).toEqual({ quantity: 1, locationId: SHOP.id });
  });

  it('shows no total as the units of a location whose figure is not known', () => {
    expect(shelfAt({ onHand: 9 }, SHOP)).toBeUndefined();
  });
});
