import type { VendureLogger } from '@vendure/core';

/** Records every line any component logs, at any level. */
export class RecordingLogger implements VendureLogger {
  readonly lines: string[] = [];

  error = (message: string | Error, context?: string): void => this.record(message, context);
  warn = this.error;
  info = this.error;
  verbose = this.error;
  debug = this.error;

  private record(message: string | Error, context = ''): void {
    const text = message instanceof Error ? `${message.message}\n${message.stack ?? ''}` : message;
    this.lines.push(`${context} ${text}`);
  }
}
