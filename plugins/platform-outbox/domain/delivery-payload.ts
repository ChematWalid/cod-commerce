import type { OutboxPayloadSchema } from '@cod/shared';
import { OutboxParkError } from './errors';
import type { OutboxDelivery } from './outbox-event';

/** What a delivery says, read by `schema`; one that does not fit it is parked. */
export function payloadOf<T>(schema: OutboxPayloadSchema<T>, { topic, payload }: OutboxDelivery): T {
  const { data } = schema.safeParse(payload);
  if (data === undefined) throw new OutboxParkError(`the ${topic} delivery is malformed`);
  return data;
}
