import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_ACTIONS,
  BUILT_IN_ROLES,
  BUILT_IN_ROLE_KEYS,
  PERMISSION_CATALOG,
  RBAC_ERROR_CODES,
  isPermissionKey,
} from '../../src/permissions/index.js';

const role = (key: string) => {
  const found = BUILT_IN_ROLES.find((r) => r.key === key);
  if (!found) throw new Error(`missing built-in role ${key}`);
  return found;
};
const OWNER_ONLY_MONEY_KEYS = [
  'finance.carrier-charges.pay',
  'finance.collections.undo',
  'finance.carrier-balance.correct',
  'finance.entries.record',
  'finance.transfers.record',
  'finance.wallets.correct',
  'finance.settings.edit',
  'finance.refunds.record',
  'finance.refunds.correct',
  'finance.compensations.record',
  'finance.compensations.correct',
  'finance.expenses.correct',
  'finance.ad-spend.correct',
  'finance.exchange-rates.correct',
  'team.salaries.pay',
];
const MANAGER_EXCLUDES = [
  ...OWNER_ONLY_MONEY_KEYS,
  'orders.parcels.correct-end',
  'orders.returns.reverse',
  'orders.acceptance.correct',
  'finance.collections.record',
  'orders.delete',
  'orders.comments.delete',
  'catalog.products.delete',
  'catalog.collections.delete',
  'offers.delete',
  'finance.study.delete',
  'team.members.remove',
  'team.roles.delete',
  'team.commissions.delete',
  'delivery.carriers.delete',
  'delivery.pricing.delete',
  'store.landing-pages.delete',
  'store.domains.remove',
  'store.stores.archive',
  'apps.disconnect',
  'settings.business.edit',
];

describe('built-in roles', () => {
  it('lists the seven keys in order', () => {
    expect([...BUILT_IN_ROLE_KEYS]).toEqual([
      'owner',
      'manager',
      'order-manager',
      'inventory-manager',
      'accountant',
      'order-tracker',
      'store-manager',
    ]);
    expect(BUILT_IN_ROLES.map((r) => r.key)).toEqual([...BUILT_IN_ROLE_KEYS]);
  });

  it('has the documented sizes', () => {
    const sizes = BUILT_IN_ROLES.map((r) => r.permissions.length);

    expect(sizes).toEqual([143, 108, 28, 25, 21, 3, 23]);
  });

  it('holds only unique catalog keys, sorted', () => {
    for (const r of BUILT_IN_ROLES) {
      expect(new Set(r.permissions).size).toBe(r.permissions.length);
      expect(r.permissions.every(isPermissionKey)).toBe(true);
      expect([...r.permissions]).toEqual([...r.permissions].sort());
    }
  });

  it('gives the manager everything except the excluded keys', () => {
    const missing = PERMISSION_CATALOG.map((e) => e.key).filter((k) => !role('manager').permissions.includes(k));

    expect([...missing].sort()).toEqual([...MANAGER_EXCLUDES].sort());
  });

  it('lets the owner, the manager and the order manager change the products of an order', () => {
    const holders = BUILT_IN_ROLES.filter((r) => r.permissions.includes('orders.items.edit')).map((r) => r.key);

    expect(holders).toEqual(['owner', 'manager', 'order-manager']);
  });

  it('lets only the owner archive stores', () => {
    const holders = BUILT_IN_ROLES.filter((r) => r.permissions.includes('store.stores.archive')).map((r) => r.key);

    expect(holders).toEqual(['owner']);
  });

  it.each(['orders.parcels.mark-lost', 'orders.parcels.settle-doubt', 'orders.acceptance.record'] as const)(
    'gives %s to the owner, the manager and the order manager',
    (key) => {
      const holders = BUILT_IN_ROLES.filter((r) => r.permissions.includes(key)).map((r) => r.key);

      expect(holders).toEqual(['owner', 'manager', 'order-manager']);
    },
  );

  it.each(['inventory.missing.view', 'inventory.missing.settle'] as const)(
    'gives %s to the owner, the manager and the inventory manager',
    (key) => {
      const holders = BUILT_IN_ROLES.filter((r) => r.permissions.includes(key)).map((r) => r.key);

      expect(holders).toEqual(['owner', 'manager', 'inventory-manager']);
    },
  );

  it('lets the owner, the manager and the order manager see which orders are short on stock', () => {
    const holders = BUILT_IN_ROLES.filter((r) => r.permissions.includes('orders.stock-warnings.view')).map(
      (r) => r.key,
    );

    expect(holders).toEqual(['owner', 'manager', 'order-manager']);
  });

  it.each(['orders.parcels.correct-end', 'orders.returns.reverse', 'orders.acceptance.correct'] as const)(
    'leaves %s to the owner',
    (key) => {
      const holders = BUILT_IN_ROLES.filter((r) => r.permissions.includes(key)).map((r) => r.key);

      expect(holders).toEqual(['owner']);
    },
  );

  it('gives the store manager every Store and Products key except archiving stores', () => {
    const inAreas = PERMISSION_CATALOG.filter((e) => e.area === 'store' || e.area === 'catalog').map((e) => e.key);
    const missing = inAreas.filter((k) => !role('store-manager').permissions.includes(k));

    expect(missing).toEqual(['store.stores.archive']);
    expect(role('store-manager').permissions).toHaveLength(inAreas.length - missing.length);
  });

  it('gives stock to the owner, the manager and the inventory manager only, but buy prices to the accountant and the locations to the order manager too', () => {
    const inventoryKeys = PERMISSION_CATALOG.filter((entry) => entry.area === 'inventory').map((entry) => entry.key);

    for (const key of inventoryKeys) {
      const holders = BUILT_IN_ROLES.filter((r) => r.permissions.includes(key)).map((r) => r.key);
      const orderManager = key === 'inventory.locations.view' ? ['order-manager'] : [];
      const accountant = key === 'inventory.buy-prices' ? ['accountant'] : [];
      expect(holders, key).toEqual(['owner', 'manager', ...orderManager, 'inventory-manager', ...accountant]);
    }
  });

  it('lets the accountant record what delivery companies pay, but not the manager', () => {
    const holders = BUILT_IN_ROLES.filter((r) => r.permissions.includes('finance.collections.record')).map(
      (r) => r.key,
    );

    expect(holders).toEqual(['owner', 'accountant']);
  });

  it('leaves every other key that moves money or corrects a figure to the owner', () => {
    for (const key of OWNER_ONLY_MONEY_KEYS) {
      const holders = BUILT_IN_ROLES.filter((r) => r.permissions.some((held) => held === key)).map((r) => r.key);
      expect(holders, key).toEqual(['owner']);
    }
  });

  it.each([
    'finance.carrier-cash.view',
    'finance.wallets.view',
    'finance.refunds.view',
    'finance.wallets.manage',
    'finance.profit.view',
    'finance.expenses.view',
    'finance.expenses.add',
    'finance.expenses.edit',
    'finance.ad-spend.view',
    'finance.ad-spend.record',
    'finance.exchange-rates.edit',
  ])('gives %s to the owner, the manager and the accountant only', (key) => {
    const holders = BUILT_IN_ROLES.filter((r) => r.permissions.some((held) => held === key)).map((r) => r.key);

    expect(holders).toEqual(['owner', 'manager', 'accountant']);
  });

  it.each(['team.salaries.view', 'team.salaries.edit'])('gives %s to the owner and the manager only', (key) => {
    const holders = BUILT_IN_ROLES.filter((r) => r.permissions.some((held) => held === key)).map((r) => r.key);

    expect(holders).toEqual(['owner', 'manager']);
  });

  it('gives the accountant finance but what only the owner may do, every order to read and buy prices', () => {
    const finance = PERMISSION_CATALOG.filter((entry) => entry.area === 'finance')
      .map((entry) => entry.key)
      .filter((key) => !OWNER_ONLY_MONEY_KEYS.includes(key));
    const orderViews = ['orders.customers.view', 'orders.returns.view', 'orders.spam.view', 'orders.view'];

    expect(role('accountant').permissions).toEqual(
      [...finance, ...orderViews, 'orders.view-all', 'inventory.buy-prices'].sort(),
    );
  });

  it('writes distinct English and Arabic labels and descriptions', () => {
    for (const r of BUILT_IN_ROLES) {
      for (const text of [r.label, r.description]) {
        expect(text.en.trim()).not.toBe('');
        expect(text.ar).toMatch(/[؀-ۿ]/);
      }
    }
    expect(new Set(BUILT_IN_ROLES.map((r) => r.label.en.toLowerCase())).size).toBe(7);
  });
});

describe('error codes and activity actions', () => {
  it('exposes the 17 rbac error codes', () => {
    expect(Object.values(RBAC_ERROR_CODES)).toHaveLength(17);
    expect(RBAC_ERROR_CODES.MEMBER_SUSPENDED).toBe('rbac.member-suspended');
    expect(RBAC_ERROR_CODES.PRIVILEGE_EXCEEDED).toBe('rbac.privilege-exceeded');
    expect(Object.values(RBAC_ERROR_CODES).every((c) => c.startsWith('rbac.'))).toBe(true);
  });

  it('exposes the five roles activity actions', () => {
    expect(Object.values(ACTIVITY_ACTIONS).filter((action) => action.startsWith('rbac.'))).toEqual([
      'rbac.role.created',
      'rbac.role.updated',
      'rbac.role.deleted',
      'rbac.role.duplicated',
      'rbac.member-access.changed',
    ]);
  });
});
