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

export function chargesBefore(madeBefore: number, open: number): number {
  if (Math.sign(madeBefore) !== Math.sign(open)) return 0;
  return open > 0 ? Math.min(madeBefore, open) : Math.max(madeBefore, open);
}
