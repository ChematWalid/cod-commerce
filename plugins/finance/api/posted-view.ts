import type { PostedView } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import type { Operation } from '../application/once';
import type { OverdraftCheck } from '../application/wallets/overdraft-check.service';
import { scopeOf } from './finance-desk';
import type { FinanceAccess } from './finance-gate';

export interface PaidOperation {
  readonly operation: Operation | null;
  readonly walletId: string | null;
}

export async function postedView(
  overdrafts: OverdraftCheck,
  ctx: RequestContext,
  { seesBalances }: FinanceAccess,
  { operation, walletId }: PaidOperation,
): Promise<PostedView> {
  if (operation === null || walletId === null) return { id: operation?.id ?? null };
  const isOverdrawn = await overdrafts.afterCommit(scopeOf(ctx), walletId, operation);
  return { id: operation.id, ...(seesBalances ? { isOverdrawn } : {}) };
}
