import type { TenantScope } from '@cod/shared';
import type { MonthlySalary } from '../costs/salaries';

export interface BaseSalaries {
  ofActive(scope: TenantScope): Promise<readonly MonthlySalary[]>;
}
