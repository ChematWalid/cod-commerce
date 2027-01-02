import type { RefusedArchive, TenancySignalsPort } from '../../domain/ports/tenancy-signals.port';

/** Keeps every signal as one line, in order. */
export class RecordingTenancySignals implements TenancySignalsPort {
  readonly seen: string[] = [];

  resolved(tier: string): void {
    this.seen.push(`resolved:${tier}`);
  }

  lookUp<T>(run: () => Promise<T>): Promise<T> {
    this.seen.push('lookUp');
    return run();
  }

  leaseEvent(event: string): void {
    this.seen.push(`lease:${event}`);
  }

  invalidationFailed(): void {
    this.seen.push('invalidationFailed');
  }

  archiveRefused({ code }: RefusedArchive): void {
    this.seen.push(`archiveRefused:${code}`);
  }
}
