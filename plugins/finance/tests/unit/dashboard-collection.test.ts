import { collectionBodySchema, collectionPreviewBodySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CHARGE_MOVES, jobOf } from '../../dashboard/model/charge-entries';
import { signOf } from '../../dashboard/model/amount';
import { NO_WALLET } from '../../dashboard/model/entry';
import {
  collectionBodyOf,
  type CollectionForm,
  type Direction,
  directionOf,
  draftOf,
  emptyCollectionOn,
  mayRecord,
  problemsOf,
  reasonsFor,
} from '../../dashboard/model/collection-form';

const ORDERS = [
  { id: '11', suggestLeaveOut: false },
  { id: '12', suggestLeaveOut: true },
  { id: '13', suggestLeaveOut: false },
];
const TODAY = '2026-12-31';
const EMPTY = emptyCollectionOn(TODAY);
const FACTS = { carrierAccountId: '8', heldKey: 'shown', openCharges: '200', orders: ORDERS };
const draft = (change: Partial<CollectionForm> = {}, direction: Direction | null = null, openCharges = '200') =>
  draftOf({ ...EMPTY, ...change }, { ...FACTS, openCharges }, direction);

describe('a collection as it is typed', () => {
  it('sends the key it was shown, no amount of its own, and leaves disputed orders out', () => {
    expect(draft()).toEqual({
      ...{ deliveryAgentId: '8', heldKey: 'shown', leaveOutOrderIds: ['12'] },
      ...{ differences: [], unpaidOrderIds: [] },
    });
  });

  it('takes a disputed order back in when ticked, and leaves out one unticked, seen or not', () => {
    expect(draft({ isLeftOut: { '12': false, '13': true, '99': true } }).leaveOutOrderIds).toEqual(['13', '99']);
  });

  it('settles charges on the side they are on', () => {
    expect([draft({ charges: '50' }).charges, draft({ charges: '50' }, null, '-350').charges]).toEqual([50, -50]);
    expect(draft({ charges: '0' }, null, '-350').charges).toBe(0);
  });

  it('gives each reason its own sign, and drops those that no longer fit the difference', () => {
    const reasons = { 'delivery-fees': '300', 'before-tracking': '70', other: '20' };

    expect(draft({ reasons }, 'minus').differences).toEqual([
      { category: 'delivery-fees', amount: -300 },
      { category: 'other', amount: -20 },
    ]);
    expect(draft({ reasons }, 'plus').differences).toEqual([
      { category: 'before-tracking', amount: 70 },
      { category: 'other', amount: 20 },
    ]);
    expect(draft({ reasons }).differences).toEqual([]);
  });

  it('names unpaid parcels only when money is short, and never one that was left out', () => {
    const isUnpaid = { '11': true, '12': true, '13': false };

    expect(draft({ isUnpaid }, 'minus').unpaidOrderIds).toEqual(['11']);
    expect(draft({ isUnpaid }, 'plus').unpaidOrderIds).toEqual([]);
  });

  it('says which field is no amount', () => {
    const form = { ...EMPTY, amount: 'x', reasons: { other: '1.5' } };

    expect(problemsOf(form)).toEqual({ amount: 'finance.amount-invalid', other: 'finance.amount-invalid' });
  });

  it('offers the reasons of its direction, the parcels apart', () => {
    expect([reasonsFor('minus'), reasonsFor('plus')]).toEqual([
      ['delivery-fees', 'other'],
      ['before-tracking', 'other'],
    ]);
    expect([directionOf(undefined), directionOf({ difference: 0 }), directionOf({ difference: -1 })]).toEqual([
      null,
      null,
      'minus',
    ]);
  });
});

describe('a collection as it is saved', () => {
  it('takes the cash of the unpaid parcels from the server, and is a body the server reads', () => {
    const asked = draft({ amount: '4000', isUnpaid: { '11': true }, reasons: { other: '100' } }, 'minus');
    const body = collectionBodyOf(
      asked,
      { unpaidAmount: 2_000 },
      { ...EMPTY, walletId: null, note: ' at the desk ' },
      TODAY,
    );

    expect(body).toMatchObject({
      ...{ amount: 4_000, walletId: null, note: 'at the desk' },
      differences: [
        { category: 'other', amount: -100 },
        { category: 'missing-parcels', amount: -2_000, orderIds: ['11'] },
      ],
    });
    expect(collectionPreviewBodySchema.safeParse(asked).success).toBe(true);
    expect(collectionBodySchema.safeParse({ ...body, idempotencyKey: crypto.randomUUID() }).success).toBe(true);
  });
});

describe('where the money of a collection goes', () => {
  it('is told while typing only when it goes into no wallet', () => {
    expect(draft({ walletId: '7' })).not.toHaveProperty('walletId');
    expect(draft({ walletId: NO_WALLET })).toMatchObject({ walletId: null });
  });
});

describe('what a collection still needs', () => {
  const NEEDS = { needsNote: false, isAllowed: true };

  it.each([
    ['nothing', NEEDS, '', true],
    ['a note', { ...NEEDS, needsNote: true }, ' ', false],
    ['a note that is written', { ...NEEDS, needsNote: true }, 'agreed', true],
    ['another member', { ...NEEDS, isAllowed: false }, 'agreed', false],
  ])('is %s', (_case, needs, note, isReady) => {
    expect(mayRecord(needs, note)).toBe(isReady);
  });
});

describe('the day a collection was received', () => {
  const saved = (receivedOn: string) =>
    collectionBodyOf(draft(), { unpaidAmount: 0 }, { walletId: '7', note: '', receivedOn }, TODAY);

  it('is left to the server for today, and starts that day otherwise', () => {
    expect(saved(TODAY)).not.toHaveProperty('occurredAt');
    expect(saved('2026-01-31')).toMatchObject({ occurredAt: '2026-01-30T23:00:00.000Z' });
    expect(
      collectionBodySchema.safeParse({ ...saved('2026-01-31'), idempotencyKey: crypto.randomUUID() }).success,
    ).toBe(true);
  });

  it('stays the day shown when midnight passes before it is saved', () => {
    const form = { ...emptyCollectionOn('2026-01-31'), walletId: '7' };

    expect(collectionBodyOf(draft(), { unpaidAmount: 0 }, form, '2026-02-01')).toMatchObject({
      occurredAt: '2026-01-30T23:00:00.000Z',
    });
  });
});

describe('what can be done about a charge', () => {
  const charge = (id: string, kind: Parameters<typeof jobOf>[0]['kind'], aboutEntryId: string | null = null) => ({
    ...{ id, kind, aboutEntryId, occurredAt: '2026-12-01T10:00:00.000Z', amount: 200 },
    ...{ storeId: null, codOrderId: null, parcelId: null, actorId: null, note: null },
  });

  it('is told by its kind, and is nothing once it was undone', () => {
    const rows = [
      charge('1', 'return-fee'),
      charge('2', 'payout-owed-back'),
      charge('3', 'paid-in-cash'),
      charge('4', 'undo', '3'),
      charge('5', 'compensation-returned'),
      charge('6', 'settled-by-collection'),
    ];

    expect(rows.map((row) => jobOf(row, rows))).toEqual([
      ...['bill', 'forgive', undefined, undefined, 'lost-parcel', undefined],
    ]);
  });
});

it('tells which way a charge moved what is owed, never who owes it now', () => {
  expect([200, -200].map((amount) => CHARGE_MOVES[signOf(amount)])).toEqual([
    'finance.adds-to-owed',
    'finance.takes-off-owed',
  ]);
});
