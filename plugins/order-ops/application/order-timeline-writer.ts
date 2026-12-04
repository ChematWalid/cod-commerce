import type { OrderEventStore, OrderTimelineWriter } from '../domain/ports/order-event-store.port';

/** Injection token of the {@link OrderTimelineWriter} another plugin's module injects (P4.S4's assignment rows). */
export const ORDER_TIMELINE_WRITER: unique symbol = Symbol('OrderTimelineWriter');

/** {@link OrderTimelineWriter} over the timeline store: a row that moves nothing names no states. */
export const timelineWriterOf = (events: OrderEventStore, clock = (): Date => new Date()): OrderTimelineWriter => ({
  append: (scope, { from = null, to = null, actorId = null, ...entry }) =>
    events.append(scope, { ...entry, from, to, actorId, occurredAt: clock() }),
});
