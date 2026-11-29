import type { ColumnOptions } from 'typeorm';

/**
 * A column holding a Vendure core id (order, variant): Postgres `integer`, read back as the decimal string the read
 * model carries. Writes pass the string through; Postgres casts it.
 */
export const CORE_ID_COLUMN: ColumnOptions = {
  type: 'integer',
  transformer: {
    to: (value: unknown): unknown => value,
    from: (value: number | null): string | null => (value === null ? null : String(value)),
  },
};
