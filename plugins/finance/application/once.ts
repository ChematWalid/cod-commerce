import type { TenantScope } from '@cod/shared';
import { FinanceResultMissingError } from '../domain/errors';
import type { FinanceKeys } from '../domain/ports/keys.port';

export interface OperationRequest {
  readonly key: string;
  readonly bodyHash: string;
}

export interface Operation {
  readonly id: string;
  readonly isNew: boolean;
}

export async function onceOrNothing(
  keys: FinanceKeys,
  tx: TenantScope,
  request: OperationRequest,
  work: () => Promise<string | null>,
): Promise<Operation | null> {
  const key = `op:${request.key}`;
  const { isNew, resultId } = await keys.claim(tx, key, request.bodyHash);
  if (!isNew) return resultId === null ? null : { id: resultId, isNew };
  const id = await work();
  if (id === null) return null;
  await keys.settle(tx, key, id);
  return { id, isNew };
}

export function requireResult(operation: Operation | null): Operation {
  if (operation === null) throw new FinanceResultMissingError();
  return operation;
}

export async function once(
  keys: FinanceKeys,
  tx: TenantScope,
  request: OperationRequest,
  work: () => Promise<string>,
): Promise<Operation> {
  return requireResult(await onceOrNothing(keys, tx, request, work));
}
