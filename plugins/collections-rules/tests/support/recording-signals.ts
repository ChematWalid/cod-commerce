import type { CollectionSignalsPort } from '../../domain/ports/collection-signals.port';

export class RecordingSignals implements CollectionSignalsPort {
  readonly seen: string[] = [];

  membershipEvent(outcome: string): void {
    this.seen.push(outcome);
  }

  recomputed(outcome: string): void {
    this.seen.push(outcome);
  }

  versionCheck(outcome: string): void {
    this.seen.push(outcome);
  }

  recomputeStore<T>(run: () => Promise<T>): Promise<T> {
    return run();
  }
}
