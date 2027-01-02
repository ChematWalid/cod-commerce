import type { ColumnOptions } from 'typeorm';

/** A column of a Vendure core id: Postgres `integer`, read back as a decimal string. */
export const CORE_ID_COLUMN: ColumnOptions = {
  type: 'integer',
  transformer: {
    to: (value: unknown): unknown => value,
    from: (value: number | null): string | null => (value === null ? null : String(value)),
  },
};
