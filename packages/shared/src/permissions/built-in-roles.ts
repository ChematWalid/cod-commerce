import type { PermissionArea } from './areas';
import { PERMISSION_CATALOG, type PermissionKey } from './catalog';
import type { LocalizedLabel } from './localized-label';

/** Keys of the seven roles every business starts with, in display order. */
export const BUILT_IN_ROLE_KEYS = [
  'owner',
  'manager',
  'order-manager',
  'inventory-manager',
  'accountant',
  'order-tracker',
  'store-manager',
] as const;

/** One of the seven built-in role keys. */
export type BuiltInRoleKey = (typeof BUILT_IN_ROLE_KEYS)[number];

/** A built-in role template. Immutable through the API (D61). */
export interface BuiltInRoleDefinition {
  readonly key: BuiltInRoleKey;
  readonly label: LocalizedLabel;
  /** Describes what the role can do, not who it is for. */
  readonly description: LocalizedLabel;
  /** Sorted, unique catalog keys. */
  readonly permissions: readonly PermissionKey[];
}

const ALL_KEYS: PermissionKey[] = PERMISSION_CATALOG.map((entry) => entry.key);

const keysIn = (...areas: PermissionArea[]): PermissionKey[] =>
  PERMISSION_CATALOG.filter((entry) => areas.includes(entry.area)).map((entry) => entry.key);

const OWNER_ONLY_MONEY_KEYS: readonly PermissionKey[] = [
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

const OWNER_ONLY_CORRECTION_KEYS: readonly PermissionKey[] = [
  'orders.parcels.correct-end',
  'orders.returns.reverse',
  'orders.acceptance.correct',
];

const MANAGER_EXCLUDED: ReadonlySet<PermissionKey> = new Set<PermissionKey>([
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
  'finance.collections.record',
  ...OWNER_ONLY_MONEY_KEYS,
  ...OWNER_ONLY_CORRECTION_KEYS,
]);

/**
 * Archiving a store takes it offline for its buyers, so no built-in role but Owner holds it; a business hands it
 * out through a custom role (D97).
 */
const STORE_MANAGER_EXCLUDED: ReadonlySet<PermissionKey> = new Set<PermissionKey>(['store.stores.archive']);

const STOCK_WARNINGS_KEY: PermissionKey = 'orders.stock-warnings.view';

const accountantOrderKeys = (): PermissionKey[] =>
  PERMISSION_CATALOG.filter((e) => e.area === 'orders' && e.level === 'view' && !e.sensitive)
    .map((e) => e.key)
    .filter((key) => key !== STOCK_WARNINGS_KEY);

const sorted = (keys: readonly PermissionKey[]): PermissionKey[] => [...new Set(keys)].sort();

/** The seven built-in roles with their permission templates. */
export const BUILT_IN_ROLES: readonly BuiltInRoleDefinition[] = [
  {
    key: 'owner',
    label: { en: 'Owner', ar: 'المالك' },
    description: {
      en: 'Can do everything in the business, including deleting records and changing settings.',
      ar: 'يستطيع فعل كل شيء في النشاط، بما في ذلك الحذف وتغيير الإعدادات.',
    },
    permissions: sorted(ALL_KEYS),
  },
  {
    key: 'manager',
    label: { en: 'Manager', ar: 'المدير' },
    description: {
      en: 'Can do everything except move or correct money, delete records, remove members or change business settings.',
      ar: 'يستطيع فعل كل شيء عدا تسجيل حركات الأموال وتصحيحها وحذف السجلات وإزالة الأعضاء وتغيير إعدادات النشاط.',
    },
    permissions: sorted(ALL_KEYS.filter((key) => !MANAGER_EXCLUDED.has(key))),
  },
  {
    key: 'order-manager',
    label: { en: 'Order manager', ar: 'مسؤول الطلبات' },
    description: {
      en: 'Can handle orders from creation to delivery, returns and buyers, and see the stock locations.',
      ar: 'يتولى الطلبات من الإنشاء حتى التسليم والمرتجعات والمشترين، ويرى مواقع المخزون.',
    },
    permissions: sorted([
      ...keysIn('orders').filter((key) => !OWNER_ONLY_CORRECTION_KEYS.includes(key)),
      'inventory.locations.view',
    ]),
  },
  {
    key: 'inventory-manager',
    label: { en: 'Inventory manager', ar: 'مسؤول المخزون' },
    description: {
      en: 'Can keep products, collections and stock up to date, including purchase prices.',
      ar: 'يحدّث المنتجات والتشكيلات والمخزون، بما في ذلك أسعار الشراء.',
    },
    permissions: sorted(keysIn('inventory', 'catalog')),
  },
  {
    key: 'accountant',
    label: { en: 'Accountant', ar: 'المحاسب' },
    description: {
      en: 'Can keep the books, read every order and record what delivery companies pay, without changing orders.',
      ar: 'يمسك الدفاتر ويطّلع على كل الطلبات ويسجّل ما تدفعه شركات التوصيل، دون تعديل الطلبات.',
    },
    permissions: sorted([
      ...keysIn('finance').filter((key) => !OWNER_ONLY_MONEY_KEYS.includes(key)),
      ...accountantOrderKeys(),
      'orders.view-all',
      'inventory.buy-prices',
    ]),
  },
  {
    key: 'order-tracker',
    label: { en: 'Order tracker', ar: 'متتبّع الطلبات' },
    description: {
      en: 'Can follow shipments and update their status, and nothing else.',
      ar: 'يتابع الشحنات ويحدّث حالتها، دون سوى ذلك.',
    },
    permissions: sorted(keysIn('tracking')),
  },
  {
    key: 'store-manager',
    label: { en: 'Store manager', ar: 'مسؤول المتجر' },
    description: {
      en: 'Can run the storefront, its pages and domains, and maintain products and collections.',
      ar: 'يدير واجهة المتجر وصفحاته ونطاقاته، ويصون المنتجات والتشكيلات.',
    },
    permissions: sorted(keysIn('store', 'catalog').filter((key) => !STORE_MANAGER_EXCLUDED.has(key))),
  },
];
