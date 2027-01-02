import type { CollectionDifferenceView, CollectionPreviewView, TenantScope } from '@cod/shared';
import { openingAmounts, payoutAmounts } from '../../domain/collections/amounts';
import { cashOf } from '../../domain/collections/coverage';
import { type CollectionPorts, readHeldAsRead } from './collection-ports';
import { type OpeningBalance, requireDayReached } from './opening-balance.service';
import type { Payout } from './record-collection.service';

export interface PayoutDraft extends Omit<Payout, 'walletId' | 'note' | 'occurredAt' | 'differences'> {
  readonly differences?: readonly CollectionDifferenceView[];
  readonly unpaidOrderIds?: readonly string[];
}

export class PreviewCollectionService {
  constructor(private readonly ports: Pick<CollectionPorts, 'carriers' | 'cash' | 'charges'>) {}

  async payout(scope: TenantScope, draft: PayoutDraft): Promise<CollectionPreviewView> {
    const { differences = [], unpaidOrderIds } = draft;
    const { orders, open } = await readHeldAsRead(this.ports, scope, draft);
    const amounts = payoutAmounts(orders, open, draft);
    const unpaid = new Set(unpaidOrderIds);
    const unpaidAmount = cashOf(orders.filter(({ id }) => unpaid.has(id)));
    const unexplained = amounts.difference + unpaidAmount - cashOf(differences);
    return { ...amounts, orderCount: orders.length, unpaidAmount, unexplained };
  }

  async opening(scope: TenantScope, draft: Omit<OpeningBalance, 'note'>): Promise<CollectionPreviewView> {
    const { carrierAccountId, endedBefore } = draft;
    requireDayReached(endedBefore);
    const { orders, open } = await readHeldAsRead(this.ports, scope, draft);
    const onDay = await this.ports.charges.onDay(scope, carrierAccountId, endedBefore);
    const amounts = openingAmounts(orders, open, onDay);
    return { ...amounts, orderCount: orders.length, unpaidAmount: 0, unexplained: 0 };
  }
}
