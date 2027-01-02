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

const between = (value: number, one: number, other: number): number =>
  Math.min(Math.max(value, Math.min(one, other)), Math.max(one, other));

export const chargesOfOpening = (onDay: number, open: number): number =>
  Math.sign(onDay) === Math.sign(open) ? between(onDay, 0, open) : 0;
