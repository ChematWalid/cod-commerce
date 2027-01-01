import { todayOf } from '../../domain/costs/business-day';
import type { CostRight, RequireRight } from '../../domain/costs/expense';
import type { FinanceCaller } from '../../domain/finance-caller';
import type { NewExchangeRate } from '../../domain/ports/exchange-rates.port';
import { once, type Operation, type OperationRequest } from '../once';
import type { CostPorts } from './cost-ports';

const rightsFor = (isPast: boolean, isFirst: boolean): readonly CostRight[] => {
  if (!isPast) return ['edit'];
  return isFirst ? ['edit', 'correct'] : ['correct'];
};

export class SetExchangeRateService {
  constructor(private readonly ports: Pick<CostPorts, 'rates' | 'keys' | 'activity'>) {}

  set(
    caller: FinanceCaller,
    rate: NewExchangeRate,
    request: OperationRequest,
    requireRight: RequireRight,
  ): Promise<Operation> {
    const { rates, keys, activity } = this.ports;
    const { scope, actorId } = caller;
    return once(keys, scope, request, async () => {
      const firstRateKey = `first-rate:${rate.currency}`;
      const { isNew: isFirst } = await keys.claim(scope, firstRateKey);
      requireRight(...rightsFor(rate.validFrom < todayOf(new Date()), isFirst));
      const id = await rates.insert(scope, { ...rate, actorId });
      if (isFirst) await keys.settle(scope, firstRateKey, id);
      await activity.record(caller, 'exchange-rate-set', id);
      return id;
    });
  }
}
