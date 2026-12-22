import type { AuthSignalsPort } from '../../domain/ports/auth-signals.port';

/** Keeps every signal as one line, in order. */
export class RecordingAuthSignals implements AuthSignalsPort {
  readonly seen: string[] = [];

  login(result: string): void {
    this.seen.push(`login:${result}`);
  }

  registration(result: string): void {
    this.seen.push(`registration:${result}`);
  }

  oauth(provider: string, result: string): void {
    this.seen.push(`oauth:${provider}:${result}`);
  }

  emailDelivery(kind: string, result: string): void {
    this.seen.push(`email:${kind}:${result}`);
  }

  traced<T>(name: string, run: () => Promise<T>): Promise<T> {
    this.seen.push(`span:${name}`);
    return run();
  }
}
