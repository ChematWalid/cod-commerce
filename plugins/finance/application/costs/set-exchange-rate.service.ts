import type { RequireRight } from '../../domain/costs/expense';
import type { FinanceCaller } from '../../domain/finance-caller';
import type { NewExchangeRate } from '../../domain/ports/exchange-rates.port';
import { once, type Operation, type OperationRequest } from '../once';
import type { CostPorts } from './cost-ports';
import { startOfRate } from './rate-rights';

export class SetExchangeRateService {
  constructor(private readonly ports: Pick<CostPorts, 'rates' | 'adSpends' | 'keys' | 'activity' | 'corrections'>) {}

  set(
    caller: FinanceCaller,
    rate: NewExchangeRate,
    request: OperationRequest,
    requireRight: RequireRight,
  ): Promise<Operation> {
    const { rates, keys, activity, corrections } = this.ports;
    const { currency, validFrom } = rate;
    const { scope, actorId } = caller;
    return once(keys, scope, request, async () => {
      const firstRateKey = `first-rate:${currency}`;
      const { isNew: isFirst } = await keys.claim(scope, firstRateKey);
      const { rights, movesPast } = await startOfRate(this.ports, scope, rate);
      requireRight(...rights);
      const id = await rates.insert(scope, { ...rate, actorId });
      if (isFirst) await keys.settle(scope, firstRateKey, id);
      await activity.record(caller, 'exchange-rate-set', id);
      if (movesPast) await corrections.pastRateChanged(scope, { rateId: id, currency, validFrom });
      return id;
    });
  }
}
