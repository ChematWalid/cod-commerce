import { randomUUID } from 'node:crypto';
import { CUSTOMERS_ERROR_CODES, SPAM_ERROR_CODES, type SpamPage, type SpamRuleDraft } from '@cod/shared';
import { customerOnce, e164Of, placeOn } from './customers-world';
import type { Exchange, MatrixRequest } from './http';
import { holdIn, restAs, type SpamBusiness, type SpamSuite } from './spam-world';

const CUSTOMER_PHONE = '0661203051';
const BLOCKED_PHONE = '0661203052';
const ALLOWED_PHONE = '0661203053';

export const SWEEP_RULE: SpamRuleDraft = {
  name: 'Sweep rule',
  enabled: true,
  action: 'spam',
  conditions: [{ field: 'quantity', op: 'gte', value: 90 }],
};
const SETTINGS = { level: 'strict', summaryEnabled: false, summaryTime: '21:30', timezone: 'Africa/Algiers' };

export interface P4Rows {
  readonly storeId: string;
  readonly holdId: string;
  readonly heldDevice: string;
  readonly blockId: string;
  readonly allowedPhoneId: string;
  readonly trustedDeviceId: string;
  readonly trustedDevice: string;
  readonly ruleId: string;
  readonly customerId: string;
  readonly customerPhone: string;
  readonly blockedPhone: string;
  readonly allowedPhone: string;
}

type Call = Pick<MatrixRequest, 'path' | 'body'>;

export interface P4SweptRoute {
  readonly method: MatrixRequest['method'];
  readonly route: string;
  readonly attack: (theirs: P4Rows) => Call;
  readonly status: number;
  readonly code?: string;
  readonly own?: { readonly call: (own: P4Rows) => Call; readonly shows: keyof P4Rows };
}

const idIn = (route: string, id: string): string => route.replace(':id', id);

const readsOwn = (route: string, shows: keyof P4Rows): P4SweptRoute => ({
  method: 'GET',
  route,
  attack: () => ({ path: route }),
  status: 200,
  own: { call: () => ({ path: route }), shows },
});

const namesStore = (
  method: P4SweptRoute['method'],
  route: string,
  body?: unknown,
  shows?: keyof P4Rows,
): P4SweptRoute => {
  const call = (rows: P4Rows): Call => ({ path: `${route}?storeId=${rows.storeId}`, body });
  return { method, route, attack: call, status: 403, ...(shows === undefined ? {} : { own: { call, shows } }) };
};

const namesRow = (
  method: P4SweptRoute['method'],
  route: string,
  id: keyof P4Rows,
  { code, body }: { readonly code: string; readonly body?: unknown },
): P4SweptRoute => ({
  method,
  route,
  attack: (theirs) => ({ path: idIn(route, theirs[id]), body }),
  status: 404,
  code,
});

const sendsValue = (route: string, body: (theirs: P4Rows) => unknown): P4SweptRoute => ({
  method: 'POST',
  route,
  attack: (theirs) => ({ path: route, body: body(theirs) }),
  status: 200,
});

export const SPAM_SWEEP: readonly P4SweptRoute[] = [
  namesStore('GET', '/spam/held', undefined, 'holdId'),
  namesStore('GET', '/spam/held/devices', undefined, 'heldDevice'),
  readsOwn('/spam/summary', 'storeId'),
  namesRow('POST', '/spam/held/:id/release', 'holdId', { code: SPAM_ERROR_CODES.HOLD_NOT_FOUND, body: {} }),
  namesRow('POST', '/spam/held/:id/discard', 'holdId', { code: SPAM_ERROR_CODES.HOLD_NOT_FOUND, body: {} }),
  {
    method: 'POST',
    route: '/spam/held/discard',
    attack: (theirs) => ({ path: '/spam/held/discard', body: { storeId: theirs.storeId } }),
    status: 403,
  },
  sendsValue('/spam/held/discard-and-block', ({ heldDevice }) => ({ deviceKey: heldDevice })),
  readsOwn('/spam/blocks', 'blockId'),
  namesRow('DELETE', '/spam/blocks/:id', 'blockId', { code: SPAM_ERROR_CODES.NOT_FOUND }),
  readsOwn('/spam/allowed-phones', 'allowedPhoneId'),
  sendsValue('/spam/allowed-phones', ({ allowedPhone }) => ({ phone: allowedPhone })),
  namesRow('DELETE', '/spam/allowed-phones/:id', 'allowedPhoneId', { code: SPAM_ERROR_CODES.NOT_FOUND }),
  readsOwn('/spam/trusted-devices', 'trustedDeviceId'),
  sendsValue('/spam/trusted-devices', ({ trustedDevice }) => ({ deviceKey: trustedDevice })),
  namesRow('DELETE', '/spam/trusted-devices/:id', 'trustedDeviceId', { code: SPAM_ERROR_CODES.NOT_FOUND }),
  namesStore('GET', '/spam/rules', undefined, 'ruleId'),
  { method: 'GET', route: '/spam/rules/schema', attack: () => ({ path: '/spam/rules/schema' }), status: 200 },
  namesStore('POST', '/spam/rules/backtest', SWEEP_RULE),
  namesStore('POST', '/spam/rules', SWEEP_RULE),
  {
    method: 'PUT',
    route: '/spam/rules/order',
    attack: (theirs) => ({ path: '/spam/rules/order', body: { ids: [theirs.ruleId] } }),
    status: 404,
    code: SPAM_ERROR_CODES.RULE_NOT_FOUND,
  },
  namesRow('PUT', '/spam/rules/:id', 'ruleId', { code: SPAM_ERROR_CODES.RULE_NOT_FOUND, body: SWEEP_RULE }),
  namesRow('DELETE', '/spam/rules/:id', 'ruleId', { code: SPAM_ERROR_CODES.RULE_NOT_FOUND }),
  namesStore('GET', '/spam/settings'),
  namesStore('PUT', '/spam/settings', SETTINGS),
  sendsValue('/orders/ban', ({ customerPhone }) => ({ phone: customerPhone, reason: 'other' })),
  sendsValue('/orders/unban', ({ blockedPhone }) => ({ phone: blockedPhone })),
];

const searchesPhone = (route: string): P4SweptRoute => {
  const call = ({ customerPhone }: P4Rows): Call => ({ path: route, body: { search: customerPhone } });
  return { method: 'POST', route, attack: call, status: 200, own: { call, shows: 'customerPhone' } };
};

export const CUSTOMERS_SWEEP: readonly P4SweptRoute[] = [
  readsOwn('/customers', 'customerId'),
  searchesPhone('/customers/search'),
  readsOwn('/customers/export', 'customerPhone'),
  searchesPhone('/customers/export'),
  {
    ...namesRow('GET', '/customers/:id', 'customerId', { code: CUSTOMERS_ERROR_CODES.NOT_FOUND }),
    own: { call: ({ customerId }) => ({ path: `/customers/${customerId}` }), shows: 'customerId' },
  },
  namesRow('PATCH', '/customers/:id', 'customerId', {
    code: CUSTOMERS_ERROR_CODES.NOT_FOUND,
    body: { internalNote: 'not yours' },
  }),
  namesRow('POST', '/customers/:id/block', 'customerId', {
    code: CUSTOMERS_ERROR_CODES.NOT_FOUND,
    body: { reason: 'other' },
  }),
  namesRow('POST', '/customers/:id/unblock', 'customerId', { code: CUSTOMERS_ERROR_CODES.NOT_FOUND, body: {} }),
];

export const ownerCall = (world: SpamSuite, business: SpamBusiness, method: MatrixRequest['method'], call: Call) =>
  restAs(world, business.owner, business.stores[0], { method, ...call });

async function made<Body>(answer: Promise<Exchange>): Promise<Body> {
  const { request, status, body } = await answer;
  if (status >= 300) throw new Error(`${request.method} ${request.path} answered ${String(status)}`);
  return body as Body;
}

export async function seedP4Rows(world: SpamSuite, business: SpamBusiness): Promise<P4Rows> {
  const [store] = business.stores;
  const trustedDevice = randomUUID();
  const heldDevice = randomUUID();
  const post = <Body>(path: string, body: unknown) => made<Body>(ownerCall(world, business, 'POST', { path, body }));
  const holdId = await holdIn(world, store, heldDevice);
  await placeOn(world, store, CUSTOMER_PHONE);
  const customer = await customerOnce(world, business, e164Of(CUSTOMER_PHONE), (row) => row.ordersCount === 1);
  await post('/orders/ban', { phone: BLOCKED_PHONE, reason: 'other' });
  const blocks = await made<SpamPage<{ id: string }>>(ownerCall(world, business, 'GET', { path: '/spam/blocks' }));
  const allowed = await post<{ id: string }>('/spam/allowed-phones', { phone: ALLOWED_PHONE });
  const trusted = await post<{ id: string }>('/spam/trusted-devices', { deviceKey: trustedDevice });
  const rule = await post<{ id: string }>('/spam/rules', SWEEP_RULE);
  return {
    storeId: store.storeId,
    holdId,
    heldDevice,
    blockId: blocks.items[0]?.id ?? '',
    allowedPhoneId: allowed.id,
    trustedDeviceId: trusted.id,
    trustedDevice,
    ruleId: rule.id,
    customerId: customer.id,
    customerPhone: e164Of(CUSTOMER_PHONE),
    blockedPhone: e164Of(BLOCKED_PHONE),
    allowedPhone: e164Of(ALLOWED_PHONE),
  };
}
