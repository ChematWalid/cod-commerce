import type { CodOrderRow } from './rows';

/** The facts that say an order's goods reached the buyer or came back; none of them is ever taken back. */
export type FixedLinesFacts = Pick<CodOrderRow, 'status'> & {
  readonly deliveredAt: Date | null;
  readonly returnedAt: Date | null;
  readonly lostAt: Date | null;
};

export const hasFixedLines = ({ status, deliveredAt, returnedAt, lostAt }: FixedLinesFacts): boolean =>
  status === 'Delivered' || status === 'Returned' || [deliveredAt, returnedAt, lostAt].some((at) => at !== null);
