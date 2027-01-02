import type { Correction } from '../../domain/costs/correction';

interface CorrectionRow {
  readonly id: string;
  readonly amount: string;
  readonly note: string | null;
  readonly actorId: number | null;
  readonly createdAt: Date;
}

export const correctionOfRow = ({ id, amount, note, actorId, createdAt }: CorrectionRow): Correction => ({
  ...{ id, amount: Number(amount), note, createdAt, actorId: actorId === null ? null : String(actorId) },
});

export function correctionsByBooked<Row extends CorrectionRow>(
  rows: readonly Row[],
  bookedIdOf: (row: Row) => string | null,
): (bookedId: string) => readonly Correction[] {
  return (bookedId) => rows.filter((row) => bookedIdOf(row) === bookedId).map(correctionOfRow);
}
