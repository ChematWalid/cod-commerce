import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { FixedCosts } from '../../domain/ports/fixed-costs.port';
import { FinanceSettingsRepository } from '../finance-settings.repository';
import { ExpenseRepository } from './expense.repository';

@Injectable()
export class FixedCostsReader implements FixedCosts {
  constructor(
    private readonly settings: FinanceSettingsRepository,
    private readonly expenses: ExpenseRepository,
  ) {}

  async areUntold(scope: TenantScope): Promise<boolean> {
    return !(await this.settings.hasNoFixedCosts(scope)) && !(await this.expenses.hasRecurring(scope));
  }
}
