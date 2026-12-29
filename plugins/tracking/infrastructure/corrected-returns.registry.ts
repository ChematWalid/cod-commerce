import type { TenantScope, UndoneReturn } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type {
  CorrectedReturns,
  CorrectedReturnsRegistrar,
  EndCorrection,
  SettledCorrection,
} from '../domain/ports/corrected-returns.port';

@Injectable()
export class RegisteredCorrectedReturns implements CorrectedReturns, CorrectedReturnsRegistrar {
  private returns: CorrectedReturns | undefined;

  register(returns: CorrectedReturns): void {
    if (this.returns !== undefined) throw new Error('What follows a corrected end is already registered');
    this.returns = returns;
  }

  async needsPerson(tx: TenantScope, order: Pick<EndCorrection, 'codOrderId' | 'storeId'>): Promise<boolean> {
    return (await this.returns?.needsPerson(tx, order)) ?? false;
  }

  async contradictedBy(tx: TenantScope, correction: EndCorrection): Promise<readonly UndoneReturn[]> {
    return (await this.returns?.contradictedBy(tx, correction)) ?? [];
  }

  async settle(tx: TenantScope, correction: SettledCorrection): Promise<void> {
    await this.returns?.settle(tx, correction);
  }
}
