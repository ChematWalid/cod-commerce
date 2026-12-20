import { INTAKE_SPOOL_LENGTH_SOURCE, type IntakeSpoolLengthSource } from '@cod/shared';
import { Injectable, type Provider } from '@nestjs/common';
import { ValkeyIntakeSpool } from './valkey-intake-spool';

/**
 * The spool length the `intake_spool_length` gauge reports (D3418): platform-metrics looks this provider up by the
 * shared {@link INTAKE_SPOOL_LENGTH_SOURCE} token, so it never imports order intake.
 */
@Injectable()
export class IntakeSpoolLength implements IntakeSpoolLengthSource {
  constructor(private readonly spool: ValkeyIntakeSpool) {}

  length(): Promise<number> {
    return this.spool.length();
  }

  /** The dead-letter stream's length: orders the replay gave up on. */
  deadLetterLength(): Promise<number> {
    return this.spool.deadLetterLength();
  }
}

/** The source and its shared token. */
export const SPOOL_LENGTH_PROVIDERS: Provider[] = [
  IntakeSpoolLength,
  { provide: INTAKE_SPOOL_LENGTH_SOURCE, useExisting: IntakeSpoolLength },
];
