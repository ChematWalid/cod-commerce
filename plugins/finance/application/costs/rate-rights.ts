import type { TenantScope } from '@cod/shared';
import { todayOf } from '../../domain/costs/business-day';
import type { CostRight } from '../../domain/costs/expense';
import type { NewExchangeRate } from '../../domain/ports/exchange-rates.port';
import type { CostPorts } from './cost-ports';

export interface RateStart {
  readonly rights: readonly CostRight[];
  readonly movesPast: boolean;
}

export async function startOfRate(
  { rates, adSpends }: Pick<CostPorts, 'rates' | 'adSpends'>,
  scope: TenantScope,
  { currency, validFrom }: Pick<NewExchangeRate, 'currency' | 'validFrom'>,
): Promise<RateStart> {
  const isUsed = (await rates.isAnyOf(scope, currency)) || (await adSpends.isAnyIn(scope, currency));
  if (!isUsed) return { rights: ['edit', 'correct'], movesPast: false };
  const movesPast = validFrom < todayOf(new Date());
  return { rights: movesPast ? ['correct'] : ['edit'], movesPast };
}
