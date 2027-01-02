import { createHash } from 'node:crypto';
import { BUSINESS_TIME_ZONE, dayStartIn, type DomainError, idSchema } from '@cod/shared';
import type { z } from 'zod';
import type { OperationRequest } from '../application/once';
import { AdSpendNotFoundError, ExpenseEntryNotFoundError, ExpenseNotFoundError } from '../domain/costs/cost-errors';
import { CompensationNotFoundError } from '../domain/dues/compensation-errors';
import { RefundNotFoundError } from '../domain/dues/due-errors';
import {
  CarrierNotFoundError,
  ChargeNotFoundError,
  CollectionNotFoundError,
  FinanceInputInvalidError,
  WalletNotFoundError,
} from '../domain/errors';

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

export const startOfDay = (day: string): Date => dayStartIn(day, BUSINESS_TIME_ZONE);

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

const pathIdOf =
  (NotFound: new () => DomainError) =>
  (id: string): string => {
    if (!idSchema.safeParse(id).success) throw new NotFound();
    return id;
  };

export const walletIdOf = pathIdOf(WalletNotFoundError);
export const carrierIdOf = pathIdOf(CarrierNotFoundError);
export const collectionIdOf = pathIdOf(CollectionNotFoundError);
export const refundIdOf = pathIdOf(RefundNotFoundError);
export const compensationIdOf = pathIdOf(CompensationNotFoundError);
export const chargeIdOf = pathIdOf(ChargeNotFoundError);
export const expenseIdOf = pathIdOf(ExpenseNotFoundError);
export const expenseEntryIdOf = pathIdOf(ExpenseEntryNotFoundError);
export const adSpendIdOf = pathIdOf(AdSpendNotFoundError);
