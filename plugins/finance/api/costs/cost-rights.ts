import type { PermissionKey } from '@cod/shared';
import { ForbiddenError } from '@vendure/core';
import type { CostRight, RequireRight } from '../../domain/costs/expense';
import type { FinanceAccess } from '../finance-gate';

export const requireRightBy =
  ({ holds }: FinanceAccess, keysOf: Readonly<Record<CostRight, readonly PermissionKey[]>>): RequireRight =>
  (right) => {
    if (!keysOf[right].every(holds)) throw new ForbiddenError();
  };
