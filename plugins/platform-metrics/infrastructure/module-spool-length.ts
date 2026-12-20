import { INTAKE_SPOOL_LENGTH_SOURCE, type IntakeSpoolLengthSource } from '@cod/shared';
import { ModuleRef } from '@nestjs/core';
import type { SpoolLengthPort } from '../application/ports';

/**
 * {@link SpoolLengthPort} over whatever module provides the shared {@link INTAKE_SPOOL_LENGTH_SOURCE} token (order
 * intake, D3418), looked up across the application on each read: this plugin never imports order intake, and the
 * source is created by its own module after this one. A missing source fails the read, which the gauges log and skip.
 */
export class ModuleSpoolLength implements SpoolLengthPort {
  constructor(private readonly modules: ModuleRef) {}

  length(): Promise<number> {
    return this.source().length();
  }

  /** The dead-letter stream's length, from whichever module provides the source. */
  deadLetterLength(): Promise<number> {
    return this.source().deadLetterLength();
  }

  private source(): IntakeSpoolLengthSource {
    return this.modules.get<IntakeSpoolLengthSource>(INTAKE_SPOOL_LENGTH_SOURCE, { strict: false });
  }
}
