import { InvalidAmountError } from '../errors';

export interface Correction {
  readonly id: string;
  readonly amount: number;
  readonly note: string | null;
  readonly actorId: string | null;
  readonly createdAt: Date;
}

export const standingAmountOf = (bookedAmount: number, corrections: readonly Pick<Correction, 'amount'>[]): number =>
  corrections.reduce((sum, { amount }) => sum + amount, bookedAmount);

export function differenceTo(wanted: number, standing: number): number {
  if (!Number.isSafeInteger(wanted) || wanted < 0) throw new InvalidAmountError();
  return wanted - standing;
}
