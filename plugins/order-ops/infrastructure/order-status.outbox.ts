import type { OutboxEventInput } from '@cod/plugin-platform-outbox';
import {
  type CodOrderState,
  type OrderActorKind,
  orderConfirmedPayloadSchema,
  orderOutcomePayloadSchema,
  orderStatusChangedPayloadSchema,
  type OutboxPayload,
  type OutboxTopic,
} from '@cod/shared';
import { statusTopicsOf } from '../domain/order-moves';

/** One recorded move of an order, as its outbox events describe it. */
export interface RecordedMove {
  /** The Vendure order id. */
  readonly orderId: string;
  readonly codOrderId: string;
  readonly storeId: string;
  readonly from: CodOrderState;
  readonly to: CodOrderState;
  readonly at: Date;
  readonly actorKind: OrderActorKind;
  readonly firstConfirm: boolean;
}

/** `order.confirmed` carries the confirm time; every other topic of a move carries the status change. */
function payloadOf(topic: OutboxTopic, move: RecordedMove): OutboxPayload {
  const { orderId, codOrderId, storeId, from, to, at, actorKind } = move;
  if (topic === 'order.confirmed')
    return orderConfirmedPayloadSchema.parse({ orderId, codOrderId, storeId, confirmedAt: at.toISOString() });
  if (topic === 'order.delivered' || topic === 'order.returned')
    return orderOutcomePayloadSchema.parse({ orderId, codOrderId, storeId, at: at.toISOString() });
  return orderStatusChangedPayloadSchema.parse({
    orderId,
    codOrderId,
    storeId,
    from,
    to,
    at: at.toISOString(),
    actorKind,
  });
}

/**
 * The outbox events of one move (D4104): about its `cod_order` row, in its store. Each payload is checked against the
 * shared contract first, so a malformed one throws and rolls the transition back instead of committing.
 */
export const orderStatusEvents = (move: RecordedMove): OutboxEventInput[] =>
  statusTopicsOf(move.from, move.to, move.firstConfirm).map((topic) => ({
    topic,
    aggregateId: move.codOrderId,
    storeId: move.storeId,
    payload: payloadOf(topic, move),
  }));
