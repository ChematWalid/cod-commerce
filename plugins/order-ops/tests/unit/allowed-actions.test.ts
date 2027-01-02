import {
  COD_ORDER_STATES,
  type CodOrderState,
  FINISHED_ORDER_STATES,
  type OrderDetailAction,
  type PermissionKey,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type ActionFlags, allowedActionsOf } from '../../domain/detail/allowed-actions';

const ALL_PERMISSIONS: readonly PermissionKey[] = [
  'orders.view',
  'orders.confirm',
  'orders.cancel',
  'orders.schedule',
  'orders.edit',
  'orders.items.edit',
  'orders.spam.unmark',
  'orders.create',
  'orders.discount',
  'orders.dispatch',
];
const FLAGS: ActionFlags = {
  hasDevice: true,
  isSpam: false,
  mergedAway: false,
  isExchange: false,
  isForFoundParcel: false,
  editReach: 'all',
  paymentEditable: true,
  takesAcceptance: false,
  hasAcceptance: false,
};

const allowed = (status: CodOrderState, permissions = ALL_PERMISSIONS, flags = FLAGS): OrderDetailAction[] =>
  allowedActionsOf(status, new Set(permissions), flags);

describe('allowedActionsOf, per status with every permission', () => {
  const EDITABLE: ActionFlags = FLAGS;
  const CONTACT: ActionFlags = { ...FLAGS, editReach: 'contact' };
  const NOTE_ONLY: ActionFlags = { ...FLAGS, editReach: 'note-only' };
  const OFTEN: OrderDetailAction[] = ['set_custom_status', 'trust_device', 'duplicate'];

  it.each<[CodOrderState, ActionFlags, OrderDetailAction[]]>([
    [
      'Pending',
      EDITABLE,
      [
        'confirm',
        'cancel',
        'schedule',
        'set_custom_status',
        'mark_spam',
        'trust_device',
        'duplicate',
        'edit',
        'edit_items',
        'discount',
      ],
    ],
    [
      'Scheduled',
      EDITABLE,
      [
        'confirm',
        'cancel',
        'schedule',
        'unschedule',
        'set_custom_status',
        'trust_device',
        'duplicate',
        'edit',
        'edit_items',
        'discount',
      ],
    ],
    ['Confirmed', EDITABLE, ['cancel', ...OFTEN, 'edit', 'edit_items', 'discount', 'dispatch']],
    ['Cancelled', NOTE_ONLY, ['restore', ...OFTEN]],
    ['Shipped', CONTACT, [...OFTEN, 'edit']],
    ['Delivered', NOTE_ONLY, OFTEN],
    ['Returned', NOTE_ONLY, OFTEN],
  ])('%s lists exactly its moves', (status, flags, expected) => {
    // Act
    const actions = allowed(status, ALL_PERMISSIONS, flags);

    // Assert
    expect(actions).toEqual(expected);
  });

  it('never lists an exchange', () => {
    expect(COD_ORDER_STATES.flatMap((state) => allowed(state))).not.toContain('exchange');
  });
});

describe('allowedActionsOf, per permission', () => {
  const permissionOf: Record<string, PermissionKey> = {
    confirm: 'orders.confirm',
    cancel: 'orders.cancel',
    schedule: 'orders.schedule',
    set_custom_status: 'orders.edit',
    mark_spam: 'orders.edit',
    trust_device: 'orders.edit',
    edit: 'orders.edit',
    edit_items: 'orders.items.edit',
    duplicate: 'orders.create',
    discount: 'orders.discount',
  };

  it.each(Object.entries(permissionOf))('%s needs %s', (action, permission) => {
    // Arrange
    const without = ALL_PERMISSIONS.filter((held) => held !== permission);

    // Act
    const withIt = allowed('Pending');
    const withoutIt = allowed('Pending', without);

    // Assert
    expect(withIt).toContain(action);
    expect(withoutIt).not.toContain(action);
  });

  it('lists dispatch only with orders.dispatch', () => {
    expect(allowed('Confirmed', ['orders.dispatch'])).toEqual(['dispatch']);
    expect(allowed('Confirmed', ['orders.view', 'orders.edit'])).not.toContain('dispatch');
  });

  it('lists nothing for a caller holding only orders.view', () => {
    expect(allowed('Pending', ['orders.view'])).toEqual([]);
  });

  it('shares orders.cancel between cancel and restore and orders.schedule between schedule and unschedule', () => {
    expect(allowed('Cancelled', ['orders.cancel'])).toEqual(['restore']);
    expect(allowed('Scheduled', ['orders.schedule'])).toEqual(['schedule', 'unschedule']);
  });
});

describe('allowedActionsOf, assign (P4.S4, R1, m12)', () => {
  const MANAGER: readonly PermissionKey[] = ['orders.view', 'orders.edit', 'orders.view-all', 'team.members.view'];

  it.each(COD_ORDER_STATES.filter((status) => !FINISHED_ORDER_STATES.includes(status)))(
    'lists assign in %s for a caller holding orders.edit, view-all and team.members.view',
    (status) => {
      expect(allowed(status, MANAGER)).toContain('assign');
    },
  );

  it.each(['Delivered', 'Cancelled', 'Returned'] as const)('leaves assign out of a %s order', (status) => {
    expect(allowed(status, MANAGER)).not.toContain('assign');
  });

  it.each<PermissionKey>(['orders.edit', 'orders.view-all', 'team.members.view'])(
    'leaves assign out without %s',
    (key) => {
      expect(
        allowed(
          'Pending',
          MANAGER.filter((held) => held !== key),
        ),
      ).not.toContain('assign');
    },
  );
});

describe('allowedActionsOf, what the buyer kept (D6618)', () => {
  const BOTH: PermissionKey[] = ['orders.acceptance.record', 'orders.acceptance.correct'];
  const ENDED: ActionFlags = { ...FLAGS, takesAcceptance: true };
  const RECORDED: ActionFlags = { ...ENDED, hasAcceptance: true };

  it.each(['Delivered', 'Returned'] as const)('records it once on a %s order, and corrects it afterwards', (status) => {
    expect(allowed(status, BOTH, ENDED)).toEqual(['record_acceptance']);
    expect(allowed(status, BOTH, RECORDED)).toEqual(['correct_acceptance']);
  });

  it('lists neither while the parcel is out', () => {
    expect(COD_ORDER_STATES.flatMap((status) => allowed(status, BOTH))).toEqual([]);
    expect(allowed('Delivered', BOTH, { ...FLAGS, hasAcceptance: true })).toEqual([]);
  });

  it('asks for the key of each: neither includes the other', () => {
    expect(allowed('Delivered', ['orders.acceptance.correct'], ENDED)).toEqual([]);
    expect(allowed('Delivered', ['orders.acceptance.record'], RECORDED)).toEqual([]);
  });
});

describe('allowedActionsOf, per fact', () => {
  it('lists trust-device only for an order that has a device', () => {
    expect(allowed('Pending', ALL_PERMISSIONS, { ...FLAGS, hasDevice: false })).not.toContain('trust_device');
  });

  it('lists mark-spam only for a pending order not yet flagged', () => {
    expect(allowed('Pending', ALL_PERMISSIONS, { ...FLAGS, isSpam: true })).not.toContain('mark_spam');
    expect(allowed('Scheduled')).not.toContain('mark_spam');
  });

  it.each<CodOrderState>(['Pending', 'Scheduled', 'Cancelled'])(
    'lists not-spam for a flagged %s order only',
    (status) => {
      expect(allowed(status, ALL_PERMISSIONS, { ...FLAGS, isSpam: true })).toContain('unmark_spam');
      expect(allowed(status, ['orders.edit'], { ...FLAGS, isSpam: true })).not.toContain('unmark_spam');
      expect(allowed(status)).not.toContain('unmark_spam');
    },
  );

  it('leaves restore out for an order merged into another, which the server never restores (#580)', () => {
    // Act
    const actions = allowed('Cancelled', ALL_PERMISSIONS, { ...FLAGS, mergedAway: true });

    // Assert
    expect(actions).not.toContain('restore');
    expect(actions).toContain('duplicate');
  });

  it('leaves dispatch out for an order made for a found parcel, which the server never sends again', () => {
    expect(allowed('Confirmed', ALL_PERMISSIONS, { ...FLAGS, isForFoundParcel: true })).not.toContain('dispatch');
    expect(allowed('Confirmed')).toContain('dispatch');
  });

  it.each(['isExchange', 'isForFoundParcel'] as const)('leaves restore out for a cancelled order with %s', (flag) => {
    expect(allowed('Cancelled', ALL_PERMISSIONS, { ...FLAGS, [flag]: true })).not.toContain('restore');
  });

  it('lists exchange for a delivered order only, to a member with both of its keys (D5308)', () => {
    const both: PermissionKey[] = ['orders.create', 'orders.returns.create'];

    expect(allowed('Delivered', both)).toContain('exchange');
    for (const key of both) expect(allowed('Delivered', [key])).not.toContain('exchange');
    for (const status of COD_ORDER_STATES.filter((state) => state !== 'Delivered')) {
      expect(allowed(status, both)).not.toContain('exchange');
    }
  });

  it('lists edit for a dispatched order (contact only) but its products and discount only while fully editable', () => {
    // Arrange
    const dispatched: ActionFlags = { ...FLAGS, editReach: 'contact' };

    // Act
    const actions = allowed('Shipped', ALL_PERMISSIONS, dispatched);

    // Assert
    expect(actions).toContain('edit');
    expect(actions).not.toContain('edit_items');
    expect(actions).not.toContain('discount');
  });

  it('lists neither edit nor discount once the payment is settled, since the server refuses both', () => {
    // Act
    const actions = allowed('Confirmed', ALL_PERMISSIONS, { ...FLAGS, paymentEditable: false });

    // Assert
    expect(actions).not.toContain('edit');
    expect(actions).not.toContain('edit_items');
    expect(actions).not.toContain('discount');
  });
});
