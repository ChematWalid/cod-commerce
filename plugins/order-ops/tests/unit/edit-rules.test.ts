import type { CodOrderState } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { buildEditDiff, changedFieldsOf, EDIT_FIELDS, type EditSnapshot } from '../../domain/edit/edit-diff';
import {
  assertEditable,
  awaitsParcelAnswer,
  editReachOf,
  needsPricing,
  outOfReachCodeOf,
  touchesContact,
} from '../../domain/edit/edit-rules';
import { BUYER } from '../fakes/edit-fakes';

type Packs = readonly (readonly [string, number])[];
const aPackOf = (variantId: string, quantity: number) => ({
  variantId: '90',
  quantity,
  contents: [{ variantId, quantity: 1 }],
});
const BEFORE: EditSnapshot = {
  total: 3_100,
  shipping: 600,
  shippingSource: 'quote',
  quantities: new Map([['7', 1]]),
  cart: { lines: [], addons: [] },
  buyer: BUYER,
};

describe('which orders an edit may change (ADR 0009 §1)', () => {
  it('re-prices any edit but one of the note, the name or the street address alone', () => {
    // Act
    const answers = [
      [EDIT_FIELDS.note],
      [EDIT_FIELDS.customerName, EDIT_FIELDS.note],
      [EDIT_FIELDS.address],
      [EDIT_FIELDS.phone],
      [],
    ].map(needsPricing);

    // Assert
    expect(answers).toEqual([false, false, false, true, false]);
  });

  it('names a change of name, phone or address as a contact edit, a note or a cart change not', () => {
    // Act
    const answers = [
      [EDIT_FIELDS.note, EDIT_FIELDS.phone],
      [EDIT_FIELDS.address],
      [EDIT_FIELDS.note, EDIT_FIELDS.items],
    ];

    // Assert
    expect(answers.map(touchesContact)).toEqual([true, true, false]);
  });

  it.each<[CodOrderState, boolean, string]>([
    ['Pending', false, 'all'],
    ['Scheduled', false, 'all'],
    ['Confirmed', false, 'all'],
    ['Confirmed', true, 'contact'],
    ['Shipped', false, 'contact'],
    ['PartiallyShipped', false, 'contact'],
    ['PartiallyDelivered', false, 'note-only'],
    ['Delivered', false, 'note-only'],
    ['Returned', false, 'note-only'],
    ['Cancelled', false, 'note-only'],
  ])('%s with a live fulfilment %s edits %s', (status, fulfilled, reach) => {
    // Act
    const answer = editReachOf(
      { status, hasFixedLines: false, isForFoundParcel: false, hasParcelInDoubt: false, hasUnsettledParcel: false },
      fulfilled,
    );

    // Assert
    expect(answer).toBe(reach);
  });

  it('edits the contact of an order whose parcel is in doubt, and refuses the rest for the parcel', () => {
    // Arrange
    const order = {
      status: 'Confirmed',
      hasFixedLines: false,
      isForFoundParcel: false,
      hasParcelInDoubt: true,
      hasUnsettledParcel: true,
    } as const;

    // Act
    const reaches = [true, false].map((fulfilled) => editReachOf(order, fulfilled));

    // Assert
    expect(reaches).toEqual(['contact', 'contact']);
    expect(outOfReachCodeOf(order)).toBe(C.PARCEL_IN_DOUBT);
    expect(outOfReachCodeOf({ ...order, hasUnsettledParcel: false })).toBe(C.ORDER_NOT_EDITABLE);
    expect(outOfReachCodeOf({ ...order, status: 'Shipped' })).toBe(C.ORDER_NOT_EDITABLE);
    expect([order, { ...order, status: 'Shipped' } as const].map(awaitsParcelAnswer)).toEqual([true, false]);
  });

  it('never changes the goods of an order made for a found parcel, also once it was taken back', () => {
    const order = { hasFixedLines: false, isForFoundParcel: true, hasParcelInDoubt: false, hasUnsettledParcel: false };

    const reaches = (['Confirmed', 'Shipped', 'Cancelled'] as const).map((status) =>
      editReachOf({ ...order, status }, false),
    );

    expect(reaches).toEqual(['contact', 'contact', 'note-only']);
  });

  it('names the parcel when its units block an order it was found for', () => {
    const order = {
      status: 'Confirmed',
      hasFixedLines: false,
      isForFoundParcel: false,
      hasParcelInDoubt: false,
      hasUnsettledParcel: true,
    } as const;

    expect([true, false].map((fulfilled) => editReachOf(order, fulfilled))).toEqual(['contact', 'all']);
    expect(outOfReachCodeOf(order)).toBe(C.PARCEL_IN_DOUBT);
  });

  it.each<CodOrderState>(['Pending', 'Confirmed', 'Shipped', 'Cancelled'])(
    'edits only the note of a %s order whose goods reached the buyer or came back',
    (status) => {
      // Act
      const reaches = [true, false].map((fulfilled) =>
        editReachOf(
          { status, hasFixedLines: true, isForFoundParcel: false, hasParcelInDoubt: false, hasUnsettledParcel: false },
          fulfilled,
        ),
      );

      // Assert
      expect(reaches).toEqual(['note-only', 'note-only']);
    },
  );

  it('refuses items or delivery past dispatch, the contact after delivery, a no-op anywhere; lets a note through', () => {
    // Act
    const refusals = [
      () => {
        assertEditable('note-only', [EDIT_FIELDS.items]);
      },
      () => {
        assertEditable('note-only', [EDIT_FIELDS.phone, EDIT_FIELDS.note]);
      },
      () => {
        assertEditable('all', []);
      },
      () => {
        assertEditable('contact', [EDIT_FIELDS.phone, EDIT_FIELDS.wilaya]);
      },
      () => {
        assertEditable('contact', [EDIT_FIELDS.items]);
      },
    ].map((run) => {
      try {
        run();
        return 'ok';
      } catch (error: unknown) {
        return (error as { code: string }).code;
      }
    });

    // Assert
    expect(refusals).toEqual([
      C.ORDER_NOT_EDITABLE,
      C.ORDER_NOT_EDITABLE,
      C.NOTHING_TO_EDIT,
      C.ORDER_NOT_EDITABLE,
      C.ORDER_NOT_EDITABLE,
    ]);
    expect(() => {
      assertEditable('contact', [EDIT_FIELDS.customerName, EDIT_FIELDS.phone, EDIT_FIELDS.address, EDIT_FIELDS.note]);
    }).not.toThrow();
    expect(() => {
      assertEditable('note-only', [EDIT_FIELDS.note]);
    }).not.toThrow();
    expect(() => {
      assertEditable('all', [EDIT_FIELDS.items, EDIT_FIELDS.phone]);
    }).not.toThrow();
  });
});

describe('the audit diff of an edit (D4309)', () => {
  it('lists what changed by field name only and omits what did not', () => {
    // Arrange
    const after: EditSnapshot = {
      ...BEFORE,
      total: 5_100,
      quantities: new Map([['7', 2]]),
      buyer: { ...BEFORE.buyer, phoneE164: '+213555000999', address: 'Rue 1' },
    };

    // Act
    const fields = changedFieldsOf(BEFORE, after);

    // Assert
    expect(fields).toEqual([EDIT_FIELDS.items, EDIT_FIELDS.phone, EDIT_FIELDS.address, EDIT_FIELDS.total]);
  });

  it('counts another colour in a pack as a change of items, though no variant of the order gains a unit', () => {
    // Arrange
    const [red, blue] = ['31', '32'];
    const packs = (inside: string): EditSnapshot => ({
      ...BEFORE,
      cart: { lines: [aPackOf(inside, 1)], addons: [] },
    });

    // Act
    const fields = [
      changedFieldsOf(packs(red), packs(blue)),
      changedFieldsOf(BEFORE, packs(red)),
      changedFieldsOf(packs(red), packs(red)),
    ];

    // Assert
    expect(fields).toEqual([[EDIT_FIELDS.items], [EDIT_FIELDS.items], []]);
  });

  it('counts an add-on that becomes a normal line as a change of items, though no variant gains a unit', () => {
    const line = { variantId: '8', quantity: 1, contents: null };
    const addon = { offerId: '503', variantId: '8', quantity: 1 };
    const sideOf = (cart: EditSnapshot['cart']): EditSnapshot => ({ ...BEFORE, cart });

    const { changedFields, payload } = buildEditDiff(
      sideOf({ lines: [], addons: [addon] }),
      sideOf({ lines: [line], addons: [] }),
      0,
    );

    expect(changedFields).toEqual([EDIT_FIELDS.items]);
    expect([payload['qtyChanges'], payload['contentsChanged']]).toEqual([[], []]);
  });

  it.each([
    ['another colour', [['31', 1]], [['32', 1]], ['90']],
    ['another colour and one more', [['31', 1]], [['32', 2]], ['90']],
    ['a colour for a pack that had none recorded', [], [['31', 1]], ['90']],
    [
      'one more of the red one, the blue one kept',
      [
        ['31', 1],
        ['32', 1],
      ],
      [
        ['31', 2],
        ['32', 1],
      ],
      [],
    ],
    ['one less', [['31', 2]], [['31', 1]], []],
    ['the pack taken out', [['31', 1]], [], []],
  ] as const)('names the pack whose choice changed, for %s', (_change, was, is, named) => {
    // Arrange
    const unitsOf = (packs: Packs) => packs.reduce((sum, [, quantity]) => sum + quantity, 0);
    const sideOf = (packs: Packs, units: number): EditSnapshot => ({
      ...BEFORE,
      quantities: new Map([['90', units]]),
      cart: { lines: packs.map(([variantId, quantity]) => aPackOf(variantId, quantity)), addons: [] },
    });

    // Act
    const { payload } = buildEditDiff(sideOf(was, Math.max(1, unitsOf(was))), sideOf(is, unitsOf(is)), 0);

    // Assert
    expect(payload['contentsChanged']).toEqual(named);
  });

  it('names no pack that is new to the order', () => {
    // Act
    const { payload } = buildEditDiff(
      BEFORE,
      { ...BEFORE, quantities: new Map([['90', 1]]), cart: { lines: [aPackOf('31', 1)], addons: [] } },
      0,
    );

    // Assert
    expect(payload['contentsChanged']).toEqual([]);
    expect(payload['qtyChanges']).toEqual(['7:1:0', '90:0:1']);
  });

  it('records numbers and ids only: no buyer value reaches the payload', () => {
    // Arrange
    const after: EditSnapshot = {
      ...BEFORE,
      total: 4_950,
      shipping: 400,
      shippingSource: 'manual',
      quantities: new Map([
        ['7', 2],
        ['8', 1],
      ]),
      buyer: { ...BEFORE.buyer, customerName: 'Someone Else', phoneE164: '+213555000999' },
    };

    // Act
    const diff = buildEditDiff(BEFORE, after, 500);

    // Assert
    expect(diff.payload).toEqual({
      changedFields: ['items', 'customerName', 'phone', 'shippingPriceSource', 'shipping', 'total'],
      totalBefore: 3_100,
      totalAfter: 4_950,
      shippingBefore: 600,
      shippingAfter: 400,
      shippingSource: 'manual',
      manualDiscount: 500,
      qtyChanges: ['7:1:2', '8:0:1'],
      contentsChanged: [],
    });
    expect(JSON.stringify(diff.payload)).not.toMatch(/Someone|555000999/);
  });
});
