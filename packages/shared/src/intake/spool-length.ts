/**
 * The intake spool's length as `platform-metrics` reads it (D3418): order intake provides it under
 * {@link INTAKE_SPOOL_LENGTH_SOURCE} and the metrics plugin looks it up by that token, so neither imports the other.
 */
export interface IntakeSpoolLengthSource {
  /** How many submits wait in the spool for Postgres to come back. */
  length(): Promise<number>;
  /** How many submits were moved to the dead-letter stream: accepted from the buyer's side, never written. */
  deadLetterLength(): Promise<number>;
}

/** Injection token of the {@link IntakeSpoolLengthSource}. */
export const INTAKE_SPOOL_LENGTH_SOURCE = 'IntakeSpoolLengthSource';
