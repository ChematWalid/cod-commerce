import { OutboxParkError } from './errors';
import type { OutboxDelivery } from './outbox-event';

type PayloadReading<T> = { readonly success: true; readonly data: T } | { readonly success: false };

interface PayloadSchema<T> {
  safeParse(payload: unknown): PayloadReading<T>;
}

/** What a delivery says, read by `schema`; one that does not fit it is parked. */
export function payloadOf<T>(schema: PayloadSchema<T>, { topic, payload }: OutboxDelivery): T {
  const reading = schema.safeParse(payload);
  if (!reading.success) throw new OutboxParkError(`the ${topic} delivery is malformed`);
  return reading.data;
}
