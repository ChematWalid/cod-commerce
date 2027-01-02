import type { Compensation } from '../../domain/dues/compensation';
import { GivenBackChargeMissingError } from '../../domain/dues/compensation-errors';
import type { DueEntry } from '../../domain/dues/due';
import type { FinanceCaller } from '../../domain/finance-caller';
import { moveWallet } from './due-entry';
import type { DuePorts } from './due-ports';

type MovePorts = Pick<DuePorts, 'ledger' | 'charges'>;

export interface CompensationMove {
  readonly kind: DueEntry['kind'];
  readonly entryId: string;
  readonly amount: number;
  readonly walletId: string | null;
  readonly occurredAt: Date;
  readonly note?: string;
  readonly correctsId?: string;
}

async function chargeNextPayout(
  { charges }: MovePorts,
  { scope, actorId }: FinanceCaller,
  { storeId, codOrderId, parcelId, carrierAccountId }: Compensation,
  { entryId: dueEntryId, amount, occurredAt, note, correctsId }: CompensationMove,
): Promise<void> {
  const charge = { carrierAccountId, storeId, codOrderId, parcelId, dueEntryId, amount, occurredAt, actorId, note };
  if (correctsId === undefined) {
    await charges.append(scope, { ...charge, kind: 'compensation-returned' });
    return;
  }
  const corrected = await charges.ofDueEntry(scope, correctsId);
  if (corrected === null) throw new GivenBackChargeMissingError();
  await charges.append(scope, { ...charge, kind: 'compensation-correction', aboutEntryId: corrected.id });
}

export async function moveCompensation(
  ports: MovePorts,
  caller: FinanceCaller,
  due: Compensation,
  move: CompensationMove,
): Promise<void> {
  const { kind, entryId: groupId, amount, walletId, occurredAt, note, correctsId } = move;
  if (kind === 'kept') return;
  if (walletId === null) {
    await chargeNextPayout(ports, caller, due, move);
    return;
  }
  const { parcelId, carrierAccountId } = due;
  const signed =
    kind === 'payment'
      ? ({ type: 'carrier-compensation', amount } as const)
      : ({ type: 'carrier-compensation-returned', amount: -amount } as const);
  await moveWallet(ports, caller, due, {
    ...{ ...signed, groupId, walletId, occurredAt, note, parcelId, carrierAccountId, correctsId },
  });
}
