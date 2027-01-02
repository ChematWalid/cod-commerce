import { EveryStorePermissions } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';

const PAY_SALARIES = 'team.salaries.pay';

@Injectable()
export class SalaryPayers {
  constructor(private readonly permissions: EveryStorePermissions) {}

  async mayPay(ctx: RequestContext): Promise<boolean> {
    return (await this.permissions.heldOf(ctx, [PAY_SALARIES])).has(PAY_SALARIES);
  }

  async requirePayer(ctx: RequestContext): Promise<void> {
    if (!(await this.mayPay(ctx))) throw new ForbiddenError();
  }
}
