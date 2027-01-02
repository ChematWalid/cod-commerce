export const OUTAGE_LOG_INTERVAL_MS = 30_000;

export interface ValkeyLogger {
  error(message: string): void;
}

export interface OutageLogOptions {
  readonly consequence: string;
  readonly logger: ValkeyLogger;
  readonly now: () => number;
}

/** Logs an outage at most once per interval, with the number of errors it kept back. */
export class OutageLog {
  private readonly options: OutageLogOptions;
  private lastLoggedAtMs = Number.NEGATIVE_INFINITY;
  private keptBack = 0;

  constructor(options: OutageLogOptions) {
    this.options = options;
  }

  report(error: unknown): void {
    const nowMs = this.options.now();
    if (nowMs - this.lastLoggedAtMs < OUTAGE_LOG_INTERVAL_MS) {
      this.keptBack += 1;
      return;
    }
    const reason = error instanceof Error ? error.message : 'unknown error';
    const repeated = this.keptBack === 0 ? '' : ` (${String(this.keptBack)} more since the last report)`;
    this.lastLoggedAtMs = nowMs;
    this.keptBack = 0;
    this.options.logger.error(`${this.options.consequence}: ${reason}${repeated}`);
  }
}
