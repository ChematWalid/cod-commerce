import type { RecordedMovement } from './movement-recorder.port';

export abstract class CountTelemetry {
  abstract asked(questions: number): void;
  abstract changed(): void;
  abstract answered(businessId: string, movement: RecordedMovement): void;
}
