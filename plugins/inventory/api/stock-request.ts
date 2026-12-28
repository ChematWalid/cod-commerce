import { bodyHashOf } from '@cod/plugin-order-ops';
import { tenantOf } from '@cod/plugin-tenancy';
import { idempotencyKeySchema } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { IdempotencyKeyRequiredError } from '../domain/errors';
import type { StockRequest } from '../domain/ports/stock-desk.port';

export function stockRequestOf(ctx: RequestContext, key: unknown, target: string, body: unknown): StockRequest {
  const parsed = idempotencyKeySchema.safeParse(key);
  if (!parsed.success) throw new IdempotencyKeyRequiredError();
  return { key: parsed.data, bodyHash: bodyHashOf(`${tenantOf(ctx).activeStoreId}:${target}`, body) };
}
