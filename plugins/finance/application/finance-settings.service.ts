import type { FinanceSettingsView, TenantScope } from '@cod/shared';
import type { FinanceCaller } from '../domain/finance-caller';
import type { FinanceActivityLog } from '../domain/ports/finance-activity.port';
import type { FinanceSettings } from '../domain/ports/finance-settings.port';
import type { FinanceKeys } from '../domain/ports/keys.port';
import { once, type Operation, type OperationRequest } from './once';

export interface FinanceSettingsPorts {
  readonly settings: FinanceSettings;
  readonly keys: FinanceKeys;
  readonly activity: FinanceActivityLog;
}

export class FinanceSettingsService {
  constructor(private readonly ports: FinanceSettingsPorts) {}

  async view(scope: TenantScope): Promise<FinanceSettingsView> {
    return { returnFee: await this.ports.settings.returnFee(scope) };
  }

  change(caller: FinanceCaller, { returnFee }: FinanceSettingsView, request: OperationRequest): Promise<Operation> {
    const { settings, keys, activity } = this.ports;
    return once(keys, caller.scope, request, async () => {
      const id = await settings.saveReturnFee(caller.scope, returnFee);
      await activity.record(caller, 'return-fee-changed', id);
      return id;
    });
  }
}
