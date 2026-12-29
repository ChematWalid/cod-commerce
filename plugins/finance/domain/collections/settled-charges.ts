import { ChargesOutOfRangeError } from '../errors';

export interface ChargesAsked {
  readonly open: number;
  readonly covered: number;
  readonly asked?: number;
}

export function chargesTaken({ open, covered, asked }: ChargesAsked): number {
  const most = Math.min(open, covered);
  const taken = asked ?? most;
  if (taken < Math.min(most, 0) || taken > Math.max(most, 0)) throw new ChargesOutOfRangeError();
  return taken;
}

export interface ChargesOnDay {
  readonly position: number;
  readonly paidDownSince: number;
  readonly paidUpSince: number;
}

const between = (value: number, one: number, other: number): number =>
  Math.min(Math.max(value, Math.min(one, other)), Math.max(one, other));

export function chargesOfOpening({ position, paidDownSince, paidUpSince }: ChargesOnDay, open: number): number {
  const paidSince = position > 0 ? paidDownSince : paidUpSince;
  const unpaid = between(position + paidSince, 0, position);
  return Math.sign(unpaid) === Math.sign(open) ? between(unpaid, 0, open) : 0;
}
