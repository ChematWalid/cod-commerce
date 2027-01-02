import type { FixedCostsView } from '@cod/shared';
import type { FinanceCaller } from '../../domain/finance-caller';
import type { CostPorts } from './cost-ports';

export class FixedCostsService {
  constructor(private readonly ports: Pick<CostPorts, 'settings' | 'activity'>) {}

  async tell(caller: FinanceCaller, { none }: FixedCostsView): Promise<void> {
    const { settings, activity } = this.ports;
    if ((await settings.hasNoFixedCosts(caller.scope)) === none) return;
    const id = await settings.saveNoFixedCosts(caller.scope, none);
    await activity.record(caller, 'fixed-costs-told', id);
  }
}
