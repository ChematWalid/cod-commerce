import { createHash } from 'node:crypto';
import { idSchema } from '@cod/shared';
import type { z } from 'zod';
import type { OperationRequest } from '../application/once';
import { FinanceInputInvalidError, WalletNotFoundError } from '../domain/errors';

interface KeyedBody {
  readonly idempotencyKey: string;
}

export interface KeyedRequest<B extends KeyedBody> {
  readonly input: Omit<B, 'idempotencyKey'>;
  readonly request: OperationRequest;
}

export function parsed<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw new FinanceInputInvalidError();
  return result.data;
}

export function keyedRequestOf<B extends KeyedBody>(
  schema: z.ZodType<B>,
  target: string,
  body: unknown,
): KeyedRequest<B> {
  const { idempotencyKey, ...input } = parsed(schema, body);
  const bodyHash = createHash('sha256')
    .update(JSON.stringify([target, input]))
    .digest('hex');
  return { input, request: { key: idempotencyKey, bodyHash } };
}

export function walletIdOf(id: string): string {
  if (!idSchema.safeParse(id).success) throw new WalletNotFoundError();
  return id;
}
