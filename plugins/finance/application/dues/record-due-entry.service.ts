import type { RefundView } from '@cod/shared';
import { type Due, type DueEntry, dueStateOf, heldBy, proposedIn } from '../../domain/dues/due';
import {
  CorrectionAbovePaymentError,
  MoreThanOwedError,
  RefundAboveProposalError,
  RefundBelowPaidError,
  RefundChangedError,
  RefundNotFoundError,
  RefundPaymentNotFoundError,
} from '../../domain/dues/due-errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import type { Operation, OperationRequest } from '../once';
import {
  type DueCorrection,
  type DuePayment,
  type DueWrite,
  type LockedDue,
  moveWallet,
  recordDueEntry,
  requireNotInFuture,
} from './due-entry';
import { listedRefundOf } from './due-list.service';
import type { DuePorts } from './due-ports';
import { lockFamilyOf, otherRefundsOf } from './refund-family';
import { refundView } from './refund-view';

const LEDGER_TYPE = 'buyer-refund';

export interface RefundAmount {
  readonly amount: number;
  readonly seen: number;
  readonly note: string;
}

function correctedPaymentOf(entries: readonly DueEntry[], id: string) {
  const payment = entries.find((entry) => entry.id === id && entry.kind === 'payment');
  if (payment === undefined || payment.walletId === null) throw new RefundPaymentNotFoundError();
  return { ...payment, walletId: payment.walletId };
}

export class RecordDueEntryService {
  constructor(private readonly ports: DuePorts) {}

  pay(caller: FinanceCaller, refundId: string, payment: DuePayment, request: OperationRequest): Promise<Operation> {
    const write = async (locked: LockedDue<Due>) => {
      const { due } = locked;
      requireNotInFuture(payment.occurredAt);
      const refund = await this.viewOf(caller, locked);
      if (payment.amount > refund.left) throw new MoreThanOwedError(refund);
      const id = await this.ports.dues.append(caller.scope, due, {
        ...payment,
        kind: 'payment',
        actorId: caller.actorId,
      });
      const { walletId, amount, occurredAt, note } = payment;
      await moveWallet(this.ports, caller, due, {
        type: LEDGER_TYPE,
        groupId: id,
        walletId,
        amount: -amount,
        occurredAt,
        note,
      });
      return id;
    };
    return this.recorded(caller, refundId, request, { change: 'refund-paid', write });
  }

  correct(
    caller: FinanceCaller,
    refundId: string,
    { correctsId, amount, note }: DueCorrection,
    request: OperationRequest,
  ): Promise<Operation> {
    const write = async ({ due, entries }: LockedDue<Due>) => {
      const payment = correctedPaymentOf(entries, correctsId);
      if (amount > heldBy(payment, entries)) throw new CorrectionAbovePaymentError();
      const { walletId, occurredAt } = payment;
      const corrected = { amount, occurredAt, note };
      const id = await this.ports.dues.append(caller.scope, due, {
        ...{ ...corrected, kind: 'correction', correctsId, actorId: caller.actorId },
      });
      await moveWallet(this.ports, caller, due, { ...corrected, type: LEDGER_TYPE, groupId: id, walletId, correctsId });
      return id;
    };
    return this.recorded(caller, refundId, request, { change: 'refund-payment-corrected', write });
  }

  change(
    caller: FinanceCaller,
    refundId: string,
    { amount, seen, note }: RefundAmount,
    request: OperationRequest,
  ): Promise<Operation> {
    const write = async ({ due, entries }: LockedDue<Due>) => {
      const proposed = proposedIn(entries) ?? 0;
      if (seen !== proposed) throw new RefundChangedError(await this.viewOf(caller, { due, entries }));
      if (amount > proposed) throw new RefundAboveProposalError();
      const ceiling = amount < proposed ? amount : null;
      if (ceiling !== null && ceiling < dueStateOf(entries).paid) throw new RefundBelowPaidError();
      const { scope, actorId } = caller;
      return this.ports.dues.append(scope, due, {
        ...{ kind: 'amount', amount: ceiling, note, occurredAt: new Date(), actorId },
      });
    };
    return this.recorded(caller, refundId, request, { change: 'refund-amount-changed', write });
  }

  private recorded(
    caller: FinanceCaller,
    refundId: string,
    request: OperationRequest,
    entry: DueWrite<Due>,
  ): Promise<Operation> {
    const lock = async (): Promise<Due> => {
      const { dues, sources } = this.ports;
      const found = await dues.findRefund(caller.scope, refundId);
      if (found === null) throw new RefundNotFoundError();
      await lockFamilyOf(sources, caller.scope, found.codOrderId);
      const due = await dues.lockRefund(caller.scope, refundId);
      if (due === null) throw new RefundNotFoundError();
      return due;
    };
    return recordDueEntry(this.ports, caller, request, { ...entry, lock });
  }

  private async viewOf({ scope }: FinanceCaller, { due, entries }: LockedDue<Due>): Promise<RefundView> {
    const orderNumbers = await this.ports.sources.orderNumbersOf(scope, [due.codOrderId]);
    const othersOf = await otherRefundsOf(this.ports, scope, [due.codOrderId]);
    return refundView(listedRefundOf(due, entries, { orderNumbers, others: othersOf(due) }));
  }
}
