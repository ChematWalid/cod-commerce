import type { ColumnOptions } from 'typeorm';

export const CORE_ID_COLUMN: ColumnOptions = {
  type: 'integer',
  transformer: {
    to: (value: unknown): unknown => value,
    from: (value: number | null): string | null => (value === null ? null : String(value)),
  },
};
