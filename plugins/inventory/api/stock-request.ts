import { idempotencyKeySchema } from '@cod/shared';
import { IdempotencyKeyRequiredError } from '../domain/errors';
import type { StockRequest } from '../domain/ports/stock-desk.port';

export function stockRequestOf(key: unknown, target: string, body: unknown): StockRequest {
  const parsed = idempotencyKeySchema.safeParse(key);
  if (!parsed.success) throw new IdempotencyKeyRequiredError();
  return { key: parsed.data, target, body };
}
