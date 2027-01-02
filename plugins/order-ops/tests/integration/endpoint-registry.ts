/**
 * The registry of every order-ops handler: its route or operation, the permission its guard asks, what another
 * business gets back, and a call aimed at a target business's ids. The coverage test checks it against the decorators;
 * the isolation sweep calls every `not-found` entry with another business's ids.
 */
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { DETAIL_ROUTES } from './endpoint-registry-detail';
import { DISCOUNT_ROUTES } from './endpoint-registry-discounts';
import { UPSELL_ROUTES } from './endpoint-registry-upsell';
import { LIST_ROUTES } from './endpoint-registry-list';
import {
  CONTACT_BODY,
  DUPLICATE_BODY,
  EDIT_BODY,
  EDIT_ORDER,
  SETTINGS,
  SWEEP_FIELD,
  VIEW,
  onOrder,
  own,
  tomorrow,
  type OperationEntry,
  type RouteEntry,
} from './endpoint-registry-kit';

export * from './endpoint-registry-kit';
export { OPERATION_REGISTRY, TIMELINE_FIELDS } from './endpoint-registry-operations';

/** Every REST route the plugin's controllers declare. */
export const ROUTE_REGISTRY: readonly RouteEntry[] = [
  own('GET', '/cancel-reasons', VIEW),
  own('POST', '/cancel-reasons', SETTINGS, () => ({ name: 'Sweep', color: 'red' })),
  own('POST', '/cancel-reasons/suggested', SETTINGS),
  own('GET', '/custom-status', VIEW),
  own('POST', '/custom-status', SETTINGS, () => ({ name: 'Sweep', color: 'red' })),
  own('GET', '/order-settings', VIEW),
  own('PUT', '/order-settings', SETTINGS, () => ({ requireCancelReason: false, useLabelStatuses: false })),
  {
    method: 'PATCH',
    route: '/cancel-reasons/:id',
    access: SETTINGS,
    foreign: 'not-found',
    notFound: C.CANCEL_REASON_UNKNOWN,
    url: (ids) => `/cancel-reasons/${ids.reasonId}`,
    body: () => ({ name: 'Taken over' }),
  },
  {
    method: 'DELETE',
    route: '/cancel-reasons/:id',
    access: SETTINGS,
    foreign: 'not-found',
    notFound: C.CANCEL_REASON_UNKNOWN,
    url: (ids) => `/cancel-reasons/${ids.reasonId}`,
  },
  {
    method: 'PATCH',
    route: '/custom-status/:id',
    access: SETTINGS,
    foreign: 'not-found',
    notFound: C.CUSTOM_STATUS_UNKNOWN,
    url: (ids) => `/custom-status/${ids.statusId}`,
    body: () => ({ name: 'Taken over' }),
  },
  onOrder('/orders/confirm/:id', 'orders.confirm', (id) => `/orders/confirm/${id}`),
  onOrder(
    '/orders/cancel/:id',
    'orders.cancel',
    (id) => `/orders/cancel/${id}`,
    () => ({}),
  ),
  onOrder(
    '/orders/schedule/:id',
    'orders.schedule',
    (id) => `/orders/schedule/${id}`,
    () => ({ scheduleDate: tomorrow() }),
  ),
  onOrder(
    'PATCH /orders/:id',
    VIEW,
    (id) => `/orders/${id}`,
    () => ({ status: 'confirmed' }),
  ),
  onOrder('/orders/:id/trust-device', 'orders.edit', (id) => `/orders/${id}/trust-device`),
  onOrder('/orders/:id/mark-spam', 'orders.edit', (id) => `/orders/${id}/mark-spam`),
  onOrder('/orders/:id/unmark-spam', 'orders.spam.unmark', (id) => `/orders/${id}/unmark-spam`),
  onOrder('GET /orders/:id/timeline', VIEW, (id) => `/orders/${id}/timeline`),
  onOrder('GET /orders/:id/comments', VIEW, (id) => `/orders/${id}/comments`),
  onOrder(
    '/orders/:id/comments',
    'orders.comment',
    (id) => `/orders/${id}/comments`,
    () => ({ body: 'Sweep' }),
  ),
  onOrder(
    'DELETE /orders/:id/comments/:commentId',
    'orders.comments.delete',
    (id, ids) => `/orders/${id}/comments/${ids.commentId}`,
  ),
  onOrder('GET /orders/:id/duplicate-prefill', 'orders.create', (id) => `/orders/${id}/duplicate-prefill`),
  onOrder(
    '/orders/:id/duplicate',
    'orders.create',
    (id) => `/orders/${id}/duplicate`,
    () => DUPLICATE_BODY,
  ),
  onOrder('GET /orders/:id/pre-confirm', 'orders.confirm', (id) => `/orders/${id}/pre-confirm`),
  own('POST', '/orders/quote', 'orders.create', () => DUPLICATE_BODY),
  own('POST', '/orders', 'orders.create', () => DUPLICATE_BODY),
  own('GET', '/orders/custom-field-definitions', VIEW),
  own('PUT', '/orders/custom-field-definitions', SETTINGS, () => ({ fields: [SWEEP_FIELD] })),
  onOrder('GET /orders/:id/custom-fields', VIEW, (id) => `/orders/${id}/custom-fields`),
  onOrder(
    'PATCH /orders/:id/custom-fields',
    'orders.edit',
    (id) => `/orders/${id}/custom-fields`,
    () => ({ values: {} }),
  ),
  onOrder(
    '/orders/:id/edit-preview',
    EDIT_ORDER,
    (id) => `/orders/${id}/edit-preview`,
    () => EDIT_BODY,
  ),
  ...DISCOUNT_ROUTES,
  ...DETAIL_ROUTES,
  ...UPSELL_ROUTES,
  ...LIST_ROUTES,
  onOrder(
    '/orders/:id/edit',
    EDIT_ORDER,
    (id) => `/orders/${id}/edit`,
    () => EDIT_BODY,
  ),
  onOrder('/orders/:id/merge', 'orders.items.edit', (id) => `/orders/${id}/merge`),
  onOrder('GET /orders/client-history', VIEW, (id) => `/orders/client-history?orderId=${id}`),
  onOrder(
    'PATCH /orders/:id/contact',
    'orders.edit',
    (id) => `/orders/${id}/contact`,
    () => CONTACT_BODY,
  ),
];

export const operationKey = (entry: OperationEntry): string => entry.operation;

export const routeKey = (entry: RouteEntry): string => `${entry.method} ${entry.route}`;
