import { DomainError, type ImportFormat } from '@cod/shared';
import { MS_PER_SECOND, ORDER_OPS_SPANS } from '../domain/constants';
import { OrderExportTooManyRowsError } from '../domain/errors';
import { rowBucketOf } from '../domain/order-signals';
import type { Annotate, ExportMode, OrderOpsMeter } from '../domain/ports/order-ops-meter.port';

/** The export a signal speaks of. */
export interface ExportRef {
  readonly exportId: string;
  readonly format: ImportFormat;
  readonly mode: ExportMode;
}

const secondsSince = (started: number): number => (performance.now() - started) / MS_PER_SECOND;

/** The code a failure carries when it is a domain error; any other fault is told apart by its class alone. */
const codeOf = (error: unknown): string => (error instanceof DomainError ? error.code : 'unknown');

export function inWriteSpan<T extends { readonly rowCount: number }>(
  meter: OrderOpsMeter,
  { mode, format }: ExportRef,
  work: () => Promise<T>,
): Promise<T> {
  return meter.span(ORDER_OPS_SPANS.EXPORT_WRITE, { kind: mode, format }, async (annotate: Annotate) => {
    const written = await work();
    annotate('rows', rowBucketOf(written.rowCount));
    return written;
  });
}

export function doneBy(meter: OrderOpsMeter, ref: ExportRef, started: number, rowCount: number): void {
  meter.exportDone({ ...ref, seconds: secondsSince(started) }, rowCount);
}

/**
 * Runs the write of one export in the `order-ops.export.write` span and tells the meter how it ended: `done` with its
 * row count (also as the span's bucket), `too_many_rows` for a filter over the cap, `failed` for any other fault. The
 * error goes on unchanged.
 */
export async function settled<T extends { readonly rowCount: number }>(
  meter: OrderOpsMeter,
  ref: ExportRef,
  work: () => Promise<T>,
): Promise<T> {
  const started = performance.now();
  try {
    const result = await inWriteSpan(meter, ref, work);
    doneBy(meter, ref, started, result.rowCount);
    return result;
  } catch (error: unknown) {
    endedBy(meter, ref, started, error);
    throw error;
  }
}

/** Tells the meter an export ended without a file, whatever the cause. */
export function endedBy(meter: OrderOpsMeter, ref: ExportRef, started: number, error: unknown): void {
  const outcome = error instanceof OrderExportTooManyRowsError ? 'too_many_rows' : 'failed';
  const errorClass = error instanceof Error ? error.constructor.name : typeof error;
  meter.exportEnded({ ...ref, seconds: secondsSince(started) }, outcome, { code: codeOf(error), errorClass });
}
