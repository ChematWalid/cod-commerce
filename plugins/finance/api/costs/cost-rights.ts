import type { PermissionKey } from '@cod/shared';
import { ForbiddenError } from '@vendure/core';
import type { RequireRight } from '../../domain/costs/expense';
import type { FinanceAccess } from '../finance-gate';

export const requireRightBy =
  <Right extends string>(
    { holds }: FinanceAccess,
    keysOf: Readonly<Record<Right, readonly PermissionKey[]>>,
  ): RequireRight<Right> =>
  (...anyOf) => {
    if (!anyOf.some((right) => keysOf[right].every(holds))) throw new ForbiddenError();
  };
