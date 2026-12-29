/** The registry's types, fixture bodies and shared builders, apart so the route and operation lists stay in size. */
import type { PermissionKey } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';

/** The ids of one business a call names; the sweep fills them with B's and calls as A. */
export interface TargetIds {
  /** A pending order's public id. */
  readonly orderId: string;
  readonly reasonId: string;
  readonly statusId: string;
  /** A live comment on that order. */
  readonly commentId: string;
}

/**
 * `not-found`: the entry's code, 404 over REST, and nothing of the target changes. `own-only`: the call names no id
 * and only ever reads or writes the caller's own business (covered by the settings isolation tests).
 */
export type ForeignOutcome = 'not-found' | 'own-only';

type Body = (ids: TargetIds) => Readonly<Record<string, unknown>>;

export type Access = PermissionKey | readonly PermissionKey[];

/** One REST route. */
export interface RouteEntry {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly route: string;
  readonly access: Access;
  readonly foreign: ForeignOutcome;
  readonly notFound?: string;
  readonly url: (ids: TargetIds) => string;
  readonly body?: Body;
}

/** One Admin API operation. */
export interface OperationEntry {
  readonly operation: string;
  readonly access: Access;
  readonly foreign: ForeignOutcome;
  readonly notFound?: string;
  readonly document: string;
  readonly variables: Body;
}

export const VIEW = 'orders.view';
export const EDIT_ORDER = ['orders.edit', 'orders.items.edit'] as const;
export const SETTINGS = 'store.settings.edit';
/** A callback a day ahead, as the shared schema wants (future, within a year). */
export const tomorrow = (): string => new Date(Date.now() + 86_400_000).toISOString();

/** The fields of an action's answer. */
export const RESULT_FIELDS =
  'id orderNumber storeId status customStatus { id name color } statusSince scheduledAt confirmedAt cancelReasonId isSpam warnings { checkId message lines }';
export const own = (method: RouteEntry['method'], route: string, access: Access, body?: Body): RouteEntry => ({
  method,
  route,
  access,
  foreign: 'own-only',
  url: () => route,
  ...(body === undefined ? {} : { body }),
});

/** A route on the target's order; `route` may start with its method (`POST` when it does not). */
export const onOrder = (
  route: string,
  access: Access,
  url: (id: string, ids: TargetIds) => string,
  body?: Body,
): RouteEntry => {
  const [method, path] = route.includes(' ') ? route.split(' ') : ['POST', route];
  return {
    method: method as RouteEntry['method'],
    route: path ?? route,
    access,
    foreign: 'not-found',
    notFound: C.ORDER_NOT_FOUND,
    url: (ids) => url(ids.orderId, ids),
    ...(body === undefined ? {} : { body }),
  };
};

/** A valid duplicate body: a buyer and one line of any variant (another business's order is 404 before pricing). */
export const DUPLICATE_BODY = {
  orderClient: {
    name: 'Sweep Buyer',
    phone: '+213555123456',
    wilayaCode: '16',
    communeOns: '1601',
    deliveryType: 'home',
  },
  orderItems: [{ variantId: '1', quantity: 1 }],
} as const;

/** A valid custom field definition; it names no id of another business. */
export const SWEEP_FIELD = {
  key: 'sweep',
  label: { ar: 'اختبار', en: 'Sweep' },
  kind: 'text',
  required: false,
  active: true,
} as const;

/** A valid edit body: the duplicate's buyer, one line and a total (another business's order is 404 before pricing). */
export const EDIT_BODY = {
  lines: [{ variantId: '1', quantity: 1 }],
  client: DUPLICATE_BODY.orderClient,
  expectedTotal: 0,
} as const;

/** A valid contact edit body (another business's order is 404 before pricing). */
export const CONTACT_BODY = { name: 'Sweep Buyer', phone: '+213555123456', address: 'Rue 1' } as const;
