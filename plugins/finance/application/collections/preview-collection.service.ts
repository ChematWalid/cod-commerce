import {
  type CollectionDifferenceView,
  type CollectionPreviewView,
  NAMES_ITS_ORDERS,
  type TenantScope,
} from '@cod/shared';
import { openingAmounts, payoutAmounts } from '../../domain/collections/amounts';
import { cashOf } from '../../domain/collections/coverage';
import { writeOffNeedsOf } from '../../domain/collections/write-off';
import { type CollectionPorts, readHeldAsRead } from './collection-ports';
import { type OpeningBalance, requireDayReached, requireNoMoneyYet } from './opening-balance.service';
import type { Payout, PayoutRecorder } from './record-collection.service';

export interface PayoutDraft extends Omit<Payout, 'walletId' | 'note' | 'occurredAt' | 'differences'> {
  readonly walletId?: string | null;
  readonly differences?: readonly CollectionDifferenceView[];
  readonly unpaidOrderIds?: readonly string[];
}

export class PreviewCollectionService {
  constructor(private readonly ports: Pick<CollectionPorts, 'carriers' | 'cash' | 'charges' | 'collections'>) {}

  async payout(
    { scope, mayWriteOff }: Pick<PayoutRecorder, 'scope' | 'mayWriteOff'>,
    draft: PayoutDraft,
  ): Promise<CollectionPreviewView> {
    const { walletId, differences = [], unpaidOrderIds } = draft;
    const { orders, open } = await readHeldAsRead(this.ports, scope, draft);
    const amounts = payoutAmounts(orders, open, draft);
    const unpaid = new Set(unpaidOrderIds);
    const unpaidAmount = cashOf(orders.filter(({ id }) => unpaid.has(id)));
    const unexplained = amounts.difference + unpaidAmount - cashOf(differences);
    const missing: CollectionDifferenceView = { category: NAMES_ITS_ORDERS, amount: -unpaidAmount };
    const lines = unpaidAmount === 0 ? differences : [...differences, missing];
    const { needsNote, needsPermission } = writeOffNeedsOf({ ...amounts, walletId, lines });
    const isAllowed = mayWriteOff || !needsPermission;
    return { ...amounts, orderCount: orders.length, unpaidAmount, unexplained, needsNote, isAllowed };
  }

  async opening(scope: TenantScope, draft: Omit<OpeningBalance, 'note'>): Promise<CollectionPreviewView> {
    const { carrierAccountId, endedBefore } = draft;
    requireDayReached(endedBefore);
    const { orders, open } = await readHeldAsRead(this.ports, scope, draft);
    await requireNoMoneyYet(this.ports, scope, carrierAccountId);
    const onDay = await this.ports.charges.onDay(scope, carrierAccountId, endedBefore);
    const amounts = openingAmounts(orders, open, onDay);
    return { ...amounts, orderCount: orders.length, unpaidAmount: 0, unexplained: 0, needsNote: true, isAllowed: true };
  }
}
