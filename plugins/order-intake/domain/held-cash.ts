import { createHash } from 'node:crypto';

export interface HeldOrder {
  readonly id: string;
  readonly storeId: string;
  readonly orderNumber: string | null;
  /** The cash the courier collected, whole DZD. */
  readonly amount: number;
  readonly endedAt: Date;
  /** Null for an order whose parcel ended before ends were recorded. */
  readonly endId: string | null;
}

export const heldFingerprintOf = (inIdOrder: readonly Pick<HeldOrder, 'id' | 'amount'>[]): string =>
  createHash('sha256')
    .update(inIdOrder.map(({ id, amount }) => `${id}:${String(amount)}`).join(','))
    .digest('hex');

export const heldFingerprintSql = (idSql: string, amountSql: string): string =>
  `encode(sha256(convert_to(COALESCE(string_agg(${idSql} || ':' || (${amountSql}), ',' ORDER BY ${idSql}), ''), 'UTF8')), 'hex')`;
