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

export interface HeldOrderSql {
  readonly id: string;
  readonly amount: string;
  readonly endedAt: string;
  readonly isDisputed: string;
}

export const heldFingerprintSql = ({ id, amount, endedAt, isDisputed }: HeldOrderSql): string => {
  const shown = [id, amount, `(EXTRACT(EPOCH FROM ${endedAt}) * 1000000)::bigint`, isDisputed].join(` || ':' || `);
  return `encode(sha256(convert_to(COALESCE(string_agg(${shown}, ',' ORDER BY ${id}), ''), 'UTF8')), 'hex')`;
};
