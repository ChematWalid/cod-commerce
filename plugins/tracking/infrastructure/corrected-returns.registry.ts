import type { ContradictedReturn, TenantScope } from '@cod/shared';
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

  async contradictedBy(tx: TenantScope, correction: EndCorrection): Promise<readonly ContradictedReturn[]> {
    return (await this.returns?.contradictedBy(tx, correction)) ?? [];
  }

  async settle(tx: TenantScope, correction: SettledCorrection): Promise<void> {
    await this.returns?.settle(tx, correction);
  }
}
