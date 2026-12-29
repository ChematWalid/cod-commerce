import { type DueMethod, type LedgerType, PLATFORM_CURRENCY_CODE } from '@cod/shared';
import type { Due, DueEntry } from '../../domain/dues/due';
import { DateInFutureError } from '../../domain/dues/due-errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import type { FinanceChange } from '../../domain/ports/finance-activity.port';
import { once, type Operation, type OperationRequest } from '../once';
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

export interface DueWrite<D extends Due> {
  readonly change: FinanceChange;
  readonly write: (locked: LockedDue<D>) => Promise<string>;
}

export interface WalletMove {
  readonly type: LedgerType;
  readonly groupId: string;
  readonly walletId: string;
  readonly amount: number;
  readonly occurredAt: Date;
  readonly parcelId?: string;
  readonly carrierAccountId?: string;
  readonly note?: string;
}

export function recordDueEntry<D extends Due>(
  { dues, keys, activity }: Pick<DuePorts, 'dues' | 'keys' | 'activity'>,
  caller: FinanceCaller,
  request: OperationRequest,
  { lock, change, write }: DueWrite<D> & { readonly lock: () => Promise<D> },
): Promise<Operation> {
  return once(keys, caller.scope, request, async () => {
    const due = await lock();
    const id = await write({ due, entries: await dues.entriesOf(caller.scope, due.id) });
    await activity.record(caller, change, id, due.storeId);
    return id;
  });
}

export async function moveWallet(
  { ledger }: Pick<DuePorts, 'ledger'>,
  { scope, actorId }: FinanceCaller,
  { storeId, codOrderId }: Due,
  move: WalletMove,
): Promise<void> {
  await ledger.postToOpenWallet(scope, {
    ...{ ...move, currency: PLATFORM_CURRENCY_CODE, storeId, codOrderId, actorId },
  });
}

export function requireNotInFuture(occurredAt: Date): void {
  if (occurredAt > new Date()) throw new DateInFutureError();
}
