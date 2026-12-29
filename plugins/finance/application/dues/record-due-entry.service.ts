import { type DueMethod, PLATFORM_CURRENCY_CODE, type RefundView } from '@cod/shared';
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
import { FinanceInputInvalidError } from '../../domain/errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import type { FinanceChange } from '../../domain/ports/finance-activity.port';
import { once, type Operation, type OperationRequest } from '../once';
import { listedRefundOf } from './due-list.service';
import type { DuePorts } from './due-ports';
import { refundView } from './refund-view';

export interface RefundPayment {
  readonly amount: number;
  readonly walletId: string;
  readonly method: DueMethod;
  readonly occurredAt: Date;
  readonly note?: string;
}

export interface RefundCorrection {
  readonly correctsId: string;
  readonly amount: number;
  readonly note: string;
}

export interface RefundAmount {
  readonly amount: number;
  readonly seen: number;
  readonly note: string;
}

interface LockedRefund {
  readonly due: Due;
  readonly entries: readonly DueEntry[];
}

interface EntryWrite {
  readonly change: FinanceChange;
  readonly write: (refund: LockedRefund) => Promise<string>;
}

interface WalletMove {
  readonly walletId: string;
  readonly amount: number;
  readonly occurredAt: Date;
  readonly note?: string;
}

function correctedPaymentOf(entries: readonly DueEntry[], id: string) {
  const payment = entries.find((entry) => entry.id === id && entry.kind === 'payment');
  if (payment === undefined || payment.walletId === null) throw new RefundPaymentNotFoundError();
  return { ...payment, walletId: payment.walletId };
}

export class RecordDueEntryService {
  constructor(private readonly ports: DuePorts) {}

  pay(caller: FinanceCaller, refundId: string, payment: RefundPayment, request: OperationRequest): Promise<Operation> {
    const write = async ({ due, entries }: LockedRefund) => {
      if (payment.occurredAt > new Date()) throw new FinanceInputInvalidError();
      if (payment.amount > dueStateOf(entries).left) throw new MoreThanOwedError();
      const id = await this.ports.dues.append(caller.scope, due, {
        ...payment,
        kind: 'payment',
        actorId: caller.actorId,
      });
      const { walletId, amount, occurredAt, note } = payment;
      await this.move(caller, due, id, { walletId, amount: -amount, occurredAt, note });
      return id;
    };
    return this.recorded(caller, refundId, request, { change: 'refund-paid', write });
  }

  correct(
    caller: FinanceCaller,
    refundId: string,
    { correctsId, amount, note }: RefundCorrection,
    request: OperationRequest,
  ): Promise<Operation> {
    const write = async ({ due, entries }: LockedRefund) => {
      const payment = correctedPaymentOf(entries, correctsId);
      if (amount > heldBy(payment, entries)) throw new CorrectionAbovePaymentError();
      const { walletId, occurredAt } = payment;
      const corrected = { amount, occurredAt, note };
      const id = await this.ports.dues.append(caller.scope, due, {
        ...{ ...corrected, kind: 'correction', correctsId, actorId: caller.actorId },
      });
      await this.move(caller, due, id, { ...corrected, walletId });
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
    const write = async ({ due, entries }: LockedRefund) => {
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
    { change, write }: EntryWrite,
  ): Promise<Operation> {
    const { dues, keys, activity } = this.ports;
    return once(keys, caller.scope, request, async () => {
      const due = await dues.lockRefund(caller.scope, refundId);
      if (due === null) throw new RefundNotFoundError();
      const id = await write({ due, entries: await dues.entriesOf(caller.scope, refundId) });
      await activity.record(caller, change, id, due.storeId);
      return id;
    });
  }

  private async viewOf({ scope }: FinanceCaller, { due, entries }: LockedRefund): Promise<RefundView> {
    return refundView(listedRefundOf(due, entries, await this.ports.sources.orderNumbersOf(scope, [due.codOrderId])));
  }

  private async move({ scope, actorId }: FinanceCaller, due: Due, groupId: string, moved: WalletMove): Promise<void> {
    const { storeId, codOrderId } = due;
    await this.ports.ledger.postToOpenWallet(scope, {
      ...{ ...moved, type: 'buyer-refund', currency: PLATFORM_CURRENCY_CODE },
      ...{ groupId, storeId, codOrderId, actorId },
    });
  }
}
