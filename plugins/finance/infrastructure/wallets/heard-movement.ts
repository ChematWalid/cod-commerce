import { type OutboxDelivery, payloadOf } from '@cod/plugin-platform-outbox';
import { stockMovementRecordedPayloadSchema } from '@cod/shared';
import { z } from 'zod';
import type { HeardMovement } from '../../domain/wallets/stock-purchase';

const heardMovementSchema = stockMovementRecordedPayloadSchema.extend({ reason: z.string() });

export const heardMovementOf = (delivery: OutboxDelivery): HeardMovement => payloadOf(heardMovementSchema, delivery);
