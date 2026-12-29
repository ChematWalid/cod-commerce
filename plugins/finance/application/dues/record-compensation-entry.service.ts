import type { CompensationView } from '@cod/shared';
import {
  type AmountChange,
  amountChangeOf,
  type Compensation,
  compensationStandingOf,
} from '../../domain/dues/compensation';
import {
  CompensationAnsweredError,
  CompensationChangedError,
  CompensationEntryNotFoundError,
  CompensationNoteRequiredError,
  CompensationNotFoundError,
  CompensationNotReversedError,
  CompensationReversedError,
  CorrectionAboveEntryError,
  MoreThanToAnswerError,
} from '../../domain/dues/compensation-errors';
import { type DueEntry, heldBy } from '../../domain/dues/due';
import type { FinanceCaller } from '../../domain/finance-caller';
import type { Operation, OperationRequest } from '../once';
import { listedCompensationOf } from './compensation-list.service';
import { compensationView } from './compensation-view';
import {
  type DueCorrection,
  type DuePayment,
  type DueWrite,
  type LockedDue,
  recordDueEntry,
  recordDueEntryOrNothing,
  requireNotInFuture,
} from './due-entry';
import type { DuePorts } from './due-ports';
import { moveCompensation } from './move-compensation';

export interface ExpectedAmount {
  readonly amount: number;
  readonly seen: number | null;
  readonly note?: string;
  readonly requirePermissionTo: (change: AmountChange) => void;
}

export interface GivenBack {
  readonly amount: number;
  readonly walletId: string | null;
  readonly occurredAt: Date;
  readonly note?: string;
}

export interface KeptMoney {
  readonly amount: number;
  readonly note: string;
}

export interface CompensationCorrection extends Operation {
  readonly walletId: string | null;
}

type Locked = LockedDue<Compensation>;

const CORRECTABLE: readonly DueEntry['kind'][] = ['payment', 'given-back', 'kept'];

function correctedIn(entries: readonly DueEntry[], id: string): DueEntry {
  const corrected = entries.find((entry) => entry.id === id && CORRECTABLE.includes(entry.kind));
  if (corrected === undefined) throw new CompensationEntryNotFoundError();
  return corrected;
}

function requireLeftToAnswer(entries: readonly DueEntry[], amount: number): void {
  const { isReversed, left } = compensationStandingOf(entries);
  if (!isReversed) throw new CompensationNotReversedError();
  if (amount > (left ?? 0)) throw new MoreThanToAnswerError();
}

function requireCorrectable(entries: readonly DueEntry[], corrected: DueEntry, amount: number): void {
  if (amount > heldBy(corrected, entries)) throw new CorrectionAboveEntryError();
  const { received, givenBack, kept } = compensationStandingOf(entries);
  if (corrected.kind === 'payment' && amount > received - givenBack - kept) throw new CompensationAnsweredError();
}

export class RecordCompensationEntryService {
  constructor(private readonly ports: DuePorts) {}

  changeExpected(
    caller: FinanceCaller,
    id: string,
    expected: ExpectedAmount,
    request: OperationRequest,
  ): Promise<Operation | null> {
    const { amount, seen, note, requirePermissionTo } = expected;
    const write = async (locked: Locked) => {
      const { isReversed, amount: last } = compensationStandingOf(locked.entries);
      if (seen !== last) throw new CompensationChangedError(await this.viewOf(caller, locked));
      if (amount === last) return null;
      const change = amountChangeOf(last, amount);
      requirePermissionTo(change);
      if (isReversed) throw new CompensationReversedError();
      if (change === 'lowered' && note === undefined) throw new CompensationNoteRequiredError();
      const { scope, actorId } = caller;
      return this.ports.dues.append(scope, locked.due, {
        ...{ kind: 'amount', amount, note, occurredAt: new Date(), actorId },
      });
    };
    const lock = () => this.locked(caller, id);
    return recordDueEntryOrNothing(this.ports, caller, request, {
      ...{ change: 'compensation-amount-changed', lock, write },
    });
  }

  receive(caller: FinanceCaller, id: string, payment: DuePayment, request: OperationRequest): Promise<Operation> {
    const write = async ({ due }: Locked) => {
      requireNotInFuture(payment.occurredAt);
      const { scope, actorId } = caller;
      const entryId = await this.ports.dues.append(scope, due, { ...payment, kind: 'payment', actorId });
      const { amount, walletId, occurredAt, note } = payment;
      await moveCompensation(this.ports, caller, due, {
        ...{ kind: 'payment', entryId, amount, walletId, occurredAt, note },
      });
      return entryId;
    };
    return this.recorded(caller, id, request, { change: 'compensation-received', write });
  }

  giveBack(caller: FinanceCaller, id: string, given: GivenBack, request: OperationRequest): Promise<Operation> {
    const write = async ({ due, entries }: Locked) => {
      requireNotInFuture(given.occurredAt);
      requireLeftToAnswer(entries, given.amount);
      const { scope, actorId } = caller;
      const entryId = await this.ports.dues.append(scope, due, { ...given, kind: 'given-back', actorId });
      await moveCompensation(this.ports, caller, due, { ...given, kind: 'given-back', entryId });
      return entryId;
    };
    return this.recorded(caller, id, request, { change: 'compensation-given-back', write });
  }

  keep(caller: FinanceCaller, id: string, kept: KeptMoney, request: OperationRequest): Promise<Operation> {
    const write = async ({ due, entries }: Locked) => {
      requireLeftToAnswer(entries, kept.amount);
      const { scope, actorId } = caller;
      return this.ports.dues.append(scope, due, { ...kept, kind: 'kept', occurredAt: new Date(), actorId });
    };
    return this.recorded(caller, id, request, { change: 'compensation-kept', write });
  }

  async correct(
    caller: FinanceCaller,
    id: string,
    { correctsId, amount, note }: DueCorrection,
    request: OperationRequest,
  ): Promise<CompensationCorrection> {
    const write = async ({ due, entries }: Locked) => {
      const corrected = correctedIn(entries, correctsId);
      requireCorrectable(entries, corrected, amount);
      const { scope, actorId } = caller;
      const { kind, walletId, occurredAt } = corrected;
      const entryId = await this.ports.dues.append(scope, due, {
        ...{ kind: 'correction', correctsId, amount, note, occurredAt, actorId },
      });
      const moved = { kind, entryId, amount: -amount, walletId, occurredAt, note, correctsId };
      await moveCompensation(this.ports, caller, due, moved);
      return entryId;
    };
    const operation = await this.recorded(caller, id, request, { change: 'compensation-corrected', write });
    const { walletId } = correctedIn(await this.ports.dues.entriesOf(caller.scope, id), correctsId);
    return { ...operation, walletId };
  }

  private recorded(
    caller: FinanceCaller,
    id: string,
    request: OperationRequest,
    entry: DueWrite<Compensation>,
  ): Promise<Operation> {
    return recordDueEntry(this.ports, caller, request, { ...entry, lock: () => this.locked(caller, id) });
  }

  private async locked({ scope }: FinanceCaller, id: string): Promise<Compensation> {
    const { dues, lock } = this.ports;
    const found = await dues.findCompensation(scope, id);
    if (found === null) throw new CompensationNotFoundError();
    await lock.hold(scope, found.carrierAccountId);
    const compensation = await dues.lockCompensation(scope, id);
    if (compensation === null) throw new CompensationNotFoundError();
    return compensation;
  }

  private async viewOf({ scope }: FinanceCaller, { due, entries }: Locked): Promise<CompensationView> {
    const numbers = await this.ports.sources.orderNumbersOf(scope, [due.codOrderId]);
    return compensationView(listedCompensationOf(due, entries, numbers));
  }
}
