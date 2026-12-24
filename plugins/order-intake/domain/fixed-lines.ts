import type { CodOrderRow } from './rows';

/** The facts that say an order's goods reached the buyer or came back; none of them is ever taken back. */
export type FixedLinesFacts = Pick<CodOrderRow, 'status'> & {
  readonly deliveredAt: Date | null;
  readonly returnedAt: Date | null;
};

/**
 * Whether the order's lines are fixed for good: a return may count units by their ids (P5.S3). The times count beside
 * the status, since an order can stay `Confirmed` while its parcel was delivered or came back.
 */
export const hasFixedLines = ({ status, deliveredAt, returnedAt }: FixedLinesFacts): boolean =>
  status === 'Delivered' || status === 'Returned' || deliveredAt !== null || returnedAt !== null;
