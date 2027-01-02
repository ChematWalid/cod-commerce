import { type DueMethod, type LedgerType, PLATFORM_CURRENCY_CODE } from '@cod/shared';
import type { Due, DueEntry } from '../../domain/dues/due';
import { DateInFutureError } from '../../domain/dues/due-errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import type { FinanceChange } from '../../domain/ports/finance-activity.port';
import type { LedgerEntry } from '../../domain/wallets/ledger-types';
import { onceOrNothing, type Operation, type OperationRequest, requireResult } from '../once';
import type { DuePorts } from './due-ports';

export interface DuePayment {
  readonly amount: number;
  readonly walletId: string;
  readonly method: DueMethod;
  readonly occurredAt: Date;
  readonly note?: string;
}

export interface DueCorrection {
  readonly correctsId: string;
  readonly amount: number;
  readonly note: string;
}

export interface LockedDue<D extends Due> {
  readonly due: D;
  readonly entries: readonly DueEntry[];
}

export interface DueWrite<D extends Due, Id extends string | null = string> {
  readonly change: FinanceChange;
  readonly write: (locked: LockedDue<D>) => Promise<Id>;
}

type DueRecording<D extends Due, Id extends string | null = string> = DueWrite<D, Id> & {
  readonly lock: () => Promise<D>;
};
type RecordingPorts = Pick<DuePorts, 'dues' | 'keys' | 'activity'>;

export interface WalletMove {
  readonly type: LedgerType;
  readonly groupId: string;
  readonly walletId: string;
  readonly amount: number;
  readonly occurredAt: Date;
  readonly parcelId?: string;
  readonly carrierAccountId?: string;
  readonly note?: string;
  readonly correctsId?: string;
}

export function recordDueEntryOrNothing<D extends Due>(
  { dues, keys, activity }: RecordingPorts,
  caller: FinanceCaller,
  request: OperationRequest,
  { lock, change, write }: DueRecording<D, string | null>,
): Promise<Operation | null> {
  return onceOrNothing(keys, caller.scope, request, async () => {
    const due = await lock();
    const id = await write({ due, entries: await dues.entriesOf(caller.scope, due.id) });
    if (id === null) return null;
    await activity.record(caller, change, id, { storeId: due.storeId });
    return id;
  });
}

export async function recordDueEntry<D extends Due>(
  ports: RecordingPorts,
  caller: FinanceCaller,
  request: OperationRequest,
  recording: DueRecording<D>,
): Promise<Operation> {
  return requireResult(await recordDueEntryOrNothing(ports, caller, request, recording));
}

export async function moveWallet(
  { ledger }: Pick<DuePorts, 'ledger'>,
  { scope, actorId }: FinanceCaller,
  { storeId, codOrderId }: Due,
  { correctsId, ...move }: WalletMove,
): Promise<void> {
  const entry: LedgerEntry = { ...move, currency: PLATFORM_CURRENCY_CODE, storeId, codOrderId, actorId };
  await (correctsId === undefined ? ledger.postToOpenWallet(scope, entry) : ledger.postCorrection(scope, entry));
}

export function requireNotInFuture(occurredAt: Date): void {
  if (occurredAt > new Date()) throw new DateInFutureError();
}
