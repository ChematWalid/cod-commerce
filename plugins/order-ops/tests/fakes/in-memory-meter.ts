import type {
  BulkActionLabel,
  ExportEnd,
  ListLabels,
  OrderOpsMeter,
  SpanAttributes,
  StandingsSurface,
} from '../../domain/ports/order-ops-meter.port';

/** An {@link OrderOpsMeter} that keeps what it was told, in order, as plain strings and objects. */
export class InMemoryOrderOpsMeter implements OrderOpsMeter {
  readonly lists: { labels: ListLabels; seconds: number }[] = [];
  readonly done: { end: ExportEnd; rowCount: number }[] = [];
  readonly ended: { end: ExportEnd; outcome: string; error: { code: string; errorClass: string } }[] = [];
  readonly givenUp: string[] = [];
  readonly queued: string[] = [];
  readonly bulk: string[] = [];
  readonly standingsFailures: string[] = [];
  readonly spans: { name: string; attributes: Record<string, string | number> }[] = [];

  listQuery(labels: ListLabels, seconds: number): void {
    this.lists.push({ labels, seconds });
  }

  exportDone(end: ExportEnd, rowCount: number): void {
    this.done.push({ end, rowCount });
  }

  exportEnded(end: ExportEnd, outcome: string, error: { code: string; errorClass: string }): void {
    this.ended.push({ end, outcome, error });
  }

  exportGivenUp({ exportId, format }: { exportId: string; format: string }, errorCode: string): void {
    this.givenUp.push(`${exportId}:${format}:${errorCode}`);
  }

  exportQueued(exportId: string): void {
    this.queued.push(exportId);
  }

  bulkAction(action: BulkActionLabel, outcome: 'ok' | 'refused'): void {
    this.bulk.push(`${action}:${outcome}`);
  }

  standingsFailed(surface: StandingsSurface, errorClass: string): void {
    this.standingsFailures.push(`${surface}:${errorClass}`);
  }

  async span<T>(
    name: string,
    attributes: SpanAttributes,
    work: (annotate: (key: string, value: string | number) => void) => Promise<T>,
  ): Promise<T> {
    const span = { name, attributes: { ...attributes } };
    this.spans.push(span);
    return work((key, value) => {
      span.attributes[key] = value;
    });
  }
}
