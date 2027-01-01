export interface PagePosition {
  readonly occurredAt: Date;
  readonly id: string;
  readonly isAhead?: boolean;
}

export interface PageWindow {
  readonly after?: PagePosition;
  readonly limit: number;
}

export interface Page<Row> {
  readonly rows: readonly Row[];
  readonly next: PagePosition | null;
}

const positionOf = ({ occurredAt, id, isAhead }: PagePosition): PagePosition => ({ occurredAt, id, isAhead });

export function pageOf<Row extends PagePosition>(found: readonly Row[], limit: number): Page<Row> {
  const rows = found.slice(0, limit);
  const last = rows.at(-1);
  const next = found.length > limit && last !== undefined ? positionOf(last) : null;
  return { rows, next };
}
