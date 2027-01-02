import { CARRIER_ROUTES, DISPATCH_ROUTES } from '@cod/shared';
import { RequestContextService } from '@vendure/core';
import { type CarrierCall, type CarrierRows, connectBody } from './carriers-sweep';
import type { Exchange, IsolationHttp, MatrixRequest } from './http';
import { aVariant, type IntakeWorldPorts, placeIn } from './intake-world';
import { ownChannel } from './matrix';
import type { BusinessWorld } from './world';

/** The carriers rows of one business, and the name of its account (a value no other business's answer may hold). */
export interface SeededCarriers extends CarrierRows {
  readonly accountName: string;
}

export interface CarriersSeed {
  readonly app: ReturnType<IntakeWorldPorts['app']>;
  readonly ports: IntakeWorldPorts;
  readonly http: IsolationHttp;
  readonly beforeDispatch?: (variantId: string) => Promise<void>;
}

const PHONES = ['0555020301', '0555020302'] as const;

/** The owner's call on the first store. @throws Error on a refusal; answers the parsed body. */
export async function asOwner(
  http: IsolationHttp,
  business: BusinessWorld,
  method: MatrixRequest['method'],
  call: CarrierCall,
): Promise<Record<string, unknown>> {
  const answer = await http.send({ ...call, method, caller: business.owner, channel: ownChannel(business) });
  if (answer.status >= 300) {
    const said = JSON.stringify(answer.body);
    throw new Error(`${business.label} ${method} ${call.path}: ${String(answer.status)} ${said}`);
  }
  return answer.body as Record<string, unknown>;
}

/** Two Confirmed orders of the first store, a courier account, and one of the orders dispatched with it. */
export async function seedCarriers(
  { app, ports, http, beforeDispatch }: CarriersSeed,
  business: BusinessWorld,
): Promise<SeededCarriers> {
  const store = business.stores[0];
  const ctx = await app.get(RequestContextService).create({ apiType: 'admin', channelOrToken: store.channelToken });
  const variantId = await aVariant(app, Number(ctx.channelId), `Carry${business.label}`, 3000);
  const intake = {
    label: business.label,
    businessId: business.businessId,
    storeId: store.id,
    channelToken: store.channelToken,
    ownerEmail: business.owner.email,
    variantId,
  };
  const orders: string[] = [];
  for (const phone of PHONES) {
    const placed = await placeIn(ports, intake, { phone });
    await asOwner(http, business, 'POST', { path: `/orders/confirm/${placed.id}`, body: {} });
    orders.push(placed.id);
  }
  const [orderId, dispatchedOrderId] = orders as [string, string];
  const memberId = business.owner.administratorId;
  const accountName = `Sweep courier ${business.label} ${business.businessId}`;
  const account = await asOwner(http, business, 'POST', {
    path: CARRIER_ROUTES.accounts,
    body: connectBody(memberId, accountName),
  });
  const accountId = String(account['id']);
  await beforeDispatch?.(variantId);
  const batch = await asOwner(http, business, 'POST', {
    path: DISPATCH_ROUTES.dispatch,
    body: { ids: [dispatchedOrderId], agentId: accountId },
  });
  const batchId = String(batch['dispatchBatchId']);
  return { accountId, accountName, memberId, orderId, dispatchedOrderId, batchId };
}

/** Shorter ids are engine ids (a member's `5`), which appear in any answer by chance. */
const MIN_ID_LENGTH = 8;

/** The answer with the ids the call named blanked, and without the id of the batch it made. */
export function shapeOf<Rows extends Record<keyof Rows, string>>(
  answer: Exchange,
  names: Rows,
): { status: number; body: string } {
  let text = JSON.stringify(answer.body).replaceAll(/"dispatchBatchId":"\d+",?/g, '');
  for (const id of Object.values<string>(names)) {
    if (id.length >= MIN_ID_LENGTH) text = text.replaceAll(id, '<id>');
  }
  return { status: answer.status, body: text };
}
