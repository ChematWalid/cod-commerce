import { describe, expect, it } from 'vitest';
import {
  PERMISSION_AREAS,
  PERMISSION_CATALOG,
  isPermissionKey,
  vendurePermissionName,
} from '../../src/permissions/index.js';

const AREA_COUNTS: Record<string, number> = {
  orders: 30,
  tracking: 3,
  catalog: 8,
  offers: 4,
  inventory: 17,
  finance: 29,
  analytics: 2,
  team: 15,
  delivery: 8,
  store: 16,
  apps: 8,
  settings: 3,
};

const STOCK_FILE_KEYS = ['inventory.stock.export', 'inventory.stock.import'];

const MONEY_KEYS = [
  'finance.carrier-cash.view',
  'finance.collections.record',
  'finance.collections.undo',
  'finance.carrier-charges.pay',
  'finance.carrier-balance.correct',
  'finance.wallets.view',
  'finance.entries.record',
  'finance.transfers.record',
  'finance.wallets.correct',
  'finance.wallets.manage',
  'finance.settings.edit',
  'finance.refunds.view',
  'finance.refunds.record',
  'finance.refunds.correct',
  'finance.compensations.record',
  'finance.compensations.correct',
];

const COST_KEYS = ['finance.profit.view', 'finance.expenses.view', 'finance.expenses.correct'];
const AD_SPEND_KEYS = ['finance.ad-spend.view', 'finance.ad-spend.record', 'finance.ad-spend.correct'];
const RATE_KEYS = ['finance.exchange-rates.edit', 'finance.exchange-rates.correct'];
const SALARY_KEYS = ['team.salaries.view', 'team.salaries.edit', 'team.salaries.pay'];

const LOCATION_KEYS = ['inventory.locations.view', 'inventory.locations.manage', 'inventory.stock.transfer'];
const PACKAGING_KEYS = ['inventory.packaging.view', 'inventory.packaging.edit', 'inventory.packaging.adjust'];
const MISSING_KEYS = ['inventory.missing.view', 'inventory.missing.settle'];

const SENSITIVE_KEYS = [
  ...MONEY_KEYS,
  'orders.view-all',
  'orders.delete',
  'orders.items.edit',
  'orders.cancel',
  'orders.returns.create',
  'orders.parcels.mark-lost',
  'orders.parcels.settle-doubt',
  'orders.acceptance.record',
  'orders.acceptance.correct',
  'orders.parcels.correct-end',
  'orders.returns.reverse',
  'orders.comments.delete',
  'orders.discount',
  'orders.spam.view-phone',
  'tracking.view-all',
  'catalog.products.delete',
  'catalog.collections.delete',
  'offers.delete',
  'inventory.stock.export',
  'inventory.stock.stop-counting',
  'inventory.buy-prices',
  'inventory.missing.settle',
  'finance.profit.view',
  'finance.expenses.correct',
  'finance.ad-spend.correct',
  'finance.exchange-rates.correct',
  ...SALARY_KEYS,
  'finance.study.view',
  'finance.study.delete',
  'team.members.remove',
  'team.roles.delete',
  'team.commissions.delete',
  'delivery.carriers.delete',
  'delivery.pricing.delete',
  'store.stores.archive',
  'store.publish',
  'store.discard',
  'store.landing-pages.delete',
  'store.domains.remove',
  'apps.disconnect',
  'settings.business.edit',
];

const ARABIC_SCRIPT = /[؀-ۿ]/;
const GRAPHQL_NAME = /^[_A-Za-z][_0-9A-Za-z]*$/;

describe('permission catalog', () => {
  it('holds exactly 143 unique keys', () => {
    const keys = PERMISSION_CATALOG.map((entry) => entry.key);

    expect(keys).toHaveLength(143);
    expect(new Set(keys).size).toBe(143);
  });

  it('has the documented count per area and 12 ordered areas', () => {
    const counts: Record<string, number> = {};
    for (const entry of PERMISSION_CATALOG) counts[entry.area] = (counts[entry.area] ?? 0) + 1;

    expect(counts).toEqual(AREA_COUNTS);
    expect(PERMISSION_AREAS).toHaveLength(12);
    expect(PERMISSION_AREAS.map((area) => area.order)).toEqual([...Array(12).keys()].map((i) => i + 1));
  });

  it('prefixes every key with its area', () => {
    for (const entry of PERMISSION_CATALOG) expect(entry.key.startsWith(`${entry.area}.`)).toBe(true);
  });

  it('marks exactly the 58 documented keys as sensitive', () => {
    const sensitive = PERMISSION_CATALOG.filter((entry) => entry.sensitive).map((entry) => entry.key);

    expect([...sensitive].sort()).toEqual([...SENSITIVE_KEYS].sort());
  });

  it('has 30 view-level keys and none is sensitive', () => {
    const views = PERMISSION_CATALOG.filter((entry) => entry.level === 'view');

    expect(views).toHaveLength(30);
    expect(views.some((entry) => entry.sensitive)).toBe(false);
  });

  it('writes distinct English and Arabic labels for every key and area', () => {
    for (const entry of [...PERMISSION_CATALOG, ...PERMISSION_AREAS]) {
      expect(entry.label.en.trim()).not.toBe('');
      expect(entry.label.ar).toMatch(ARABIC_SCRIPT);
      expect(entry.label.ar).not.toBe(entry.label.en);
    }
  });

  it('explains the keys that open only part of a job, or show more than their name says, in both languages', () => {
    const explained = PERMISSION_CATALOG.flatMap(({ key, help }) => (help === undefined ? [] : [{ key, help }]));

    expect(explained.map(({ key }) => key)).toEqual([
      'orders.acceptance.record',
      'orders.acceptance.correct',
      'orders.stock-warnings.view',
      ...STOCK_FILE_KEYS,
      ...LOCATION_KEYS,
      ...PACKAGING_KEYS,
      ...MISSING_KEYS,
      ...COST_KEYS,
      ...AD_SPEND_KEYS,
      ...RATE_KEYS,
      ...MONEY_KEYS,
      ...SALARY_KEYS,
    ]);
    for (const { key, help } of explained) {
      expect(help.en.trim(), key).not.toBe('');
      expect(help.ar, key).toMatch(ARABIC_SCRIPT);
    }
  });

  it.each([
    [
      'en',
      [
        'refunds and delivery company payouts included',
        'by amount and order number',
        'one employee',
        '“See purchase prices”',
        '“See expenses”',
      ],
    ],
    [
      'ar',
      [
        'المبالغ المستردة',
        'مدفوعات شركات التوصيل',
        'بالمبلغ ورقم الطلب',
        'موظف واحد',
        '«الاطلاع على أسعار الشراء»',
        '«عرض المصاريف»',
      ],
    ],
  ] as const)('says in %s all that a balance shows and what else it needs', (language, parts) => {
    const help = PERMISSION_CATALOG.find(({ key }) => key === 'finance.wallets.view')?.help?.[language];

    for (const part of parts) expect(help).toContain(part);
  });

  it('says in both languages whose salary a holder of team.salaries.edit cannot set', () => {
    const help = PERMISSION_CATALOG.find(({ key }) => key === 'team.salaries.edit')?.help;

    expect(help?.en).toContain('has a permission they don’t have');
    expect(help?.ar).toContain('لديه صلاحية لا يملكها');
  });

  it.each([
    ['finance.profit.view', 'few sales', 'purchase price', 'مبيعات قليلة', 'سعر الشراء'],
    ['finance.profit.view', 'no other expense was recorded', 'one person’s pay', 'مصروف آخر', 'راتب شخص واحد'],
    ['finance.expenses.view', 'one day', 'one person’s pay', 'يوم واحد', 'راتب شخص واحد'],
    ['finance.wallets.view', 'one day', 'one person’s pay', 'يوم واحد', 'راتب شخص واحد'],
  ])('says in both languages what %s lets one work back', (key, ...parts) => {
    const help = PERMISSION_CATALOG.find((entry) => entry.key === key)?.help;
    const [enWhen, enWhat, arWhen, arWhat] = parts;

    expect(help?.en).toContain(enWhen);
    expect(help?.en).toContain(enWhat);
    expect(help?.ar).toContain(arWhen);
    expect(help?.ar).toContain(arWhat);
  });

  it.each(['finance.records.add', 'finance.records.view', 'finance.records.delete', 'finance.expenses.delete'])(
    'no longer knows %s, which opened nothing',
    (key) => {
      expect(isPermissionKey(key)).toBe(false);
    },
  );

  it('gives each key a distinct English label inside its area', () => {
    const seen = new Set(PERMISSION_CATALOG.map((entry) => `${entry.area}|${entry.label.en}`));

    expect(seen.size).toBe(143);
  });
});

describe('changing the products of an order', () => {
  it('has a key of its own, apart from the order details', () => {
    const entry = PERMISSION_CATALOG.find(({ key }) => key === 'orders.items.edit');

    expect(entry).toMatchObject({
      level: 'full',
      sensitive: true,
      label: { en: 'Change the products of an order', ar: 'تغيير منتجات الطلب' },
    });
  });
});

describe('vendurePermissionName', () => {
  it('maps dotted keys to legal, distinct GraphQL enum names', () => {
    const names = PERMISSION_CATALOG.map((entry) => vendurePermissionName(entry.key));

    for (const name of names) expect(name).toMatch(GRAPHQL_NAME);
    expect(new Set(names).size).toBe(143);
  });

  it('uses Cod plus PascalCase of the segments', () => {
    expect(vendurePermissionName('orders.cancel')).toBe('CodOrdersCancel');
    expect(vendurePermissionName('orders.view-all')).toBe('CodOrdersViewAll');
  });
});

describe('isPermissionKey', () => {
  it('accepts catalog keys only', () => {
    expect(isPermissionKey('orders.cancel')).toBe(true);
    expect(isPermissionKey('orders.nope')).toBe(false);
    expect(isPermissionKey(42)).toBe(false);
  });
});
