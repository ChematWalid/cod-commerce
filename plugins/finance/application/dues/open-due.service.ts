import type { TenantScope } from '@cod/shared';
import { lastAmountOf } from '../../domain/dues/due';
import { RefundOrderNotFoundError } from '../../domain/dues/due-errors';
import { exchangeProposalOf, owedOnExchange, type Proposal, type RefundOrder } from '../../domain/dues/proposal';
import type { DuePorts } from './due-ports';

export class OpenDueService {
  constructor(private readonly ports: Pick<DuePorts, 'dues' | 'sources'>) {}

  async refresh(tx: TenantScope, codOrderId: string): Promise<'posted' | 'repeated'> {
    let isChanged = false;
    for (const order of await this.lockedFamily(tx, codOrderId)) {
      for (const proposal of await this.proposalsOf(tx, order)) {
        if (await this.propose(tx, proposal)) isChanged = true;
      }
    }
    return isChanged ? 'posted' : 'repeated';
  }

  private async lockedFamily(tx: TenantScope, codOrderId: string): Promise<readonly RefundOrder[]> {
    const { sources } = this.ports;
    const family = await sources.familyOf(tx, codOrderId);
    if (family.length === 0) throw new RefundOrderNotFoundError(codOrderId);
    await sources.lockOrders(
      tx,
      family.map(({ id }) => id),
    );
    return sources.familyOf(tx, codOrderId);
  }

  private async proposalsOf(tx: TenantScope, order: RefundOrder): Promise<readonly Proposal[]> {
    const { sources } = this.ports;
    const { id: codOrderId, storeId } = order;
    const ofReturns = (await sources.refundsOfReturns(tx, codOrderId)).map(({ returnId, amount, processedAt }) => ({
      ...{ storeId, codOrderId, returnId, amount, dueAt: processedAt },
    }));
    if (order.exchangeCredit === null) return ofReturns;
    const owed = owedOnExchange(order);
    const amount = owed > 0 && (await sources.creditStands(tx, codOrderId)) ? owed : 0;
    return [...ofReturns, exchangeProposalOf(order, amount)];
  }

  private async propose(tx: TenantScope, { amount, ...refund }: Proposal): Promise<boolean> {
    const { dues } = this.ports;
    const found = await dues.lockRefundOf(tx, refund);
    if (found === null && amount === 0) return false;
    const due = found ?? (await dues.openRefund(tx, refund));
    if (lastAmountOf('proposal', await dues.entriesOf(tx, due.id)) === amount) return false;
    await dues.append(tx, due, { kind: 'proposal', amount, occurredAt: new Date() });
    return true;
  }
}
