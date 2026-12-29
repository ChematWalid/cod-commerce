import type { TenantScope } from '@cod/shared';
import { NO_MONEY } from '../../domain/constants';
import type { Operation } from '../once';
import { balanceOf, type WalletDeskPorts } from './wallet-desk-ports';

export class OverdraftCheck {
  constructor(private readonly ports: WalletDeskPorts) {}

  async afterCommit(scope: TenantScope, walletId: string, { id, isNew }: Operation): Promise<boolean> {
    const isOverdrawn = (await balanceOf(this.ports.ledger, scope, walletId)) < NO_MONEY;
    if (isOverdrawn && isNew) {
      this.ports.signals.overdrawn({ businessId: scope.businessId, walletId, operationId: id });
    }
    return isOverdrawn;
  }
}
