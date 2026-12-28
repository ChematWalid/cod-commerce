export interface PagePosition {
  readonly occurredAt: Date;
  readonly id: string;
}

export interface PageWindow {
  readonly after?: PagePosition;
  readonly limit: number;
}

export interface Page<Row> {
  readonly rows: readonly Row[];
  readonly next: PagePosition | null;
}

export function pageOf<Row extends PagePosition>(found: readonly Row[], limit: number): Page<Row> {
  const rows = found.slice(0, limit);
  const last = rows.at(-1);
  const next = found.length > limit && last !== undefined ? { occurredAt: last.occurredAt, id: last.id } : null;
  return { rows, next };
}
