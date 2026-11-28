import type { IntakeHoldReason } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { IntakeScreening } from '../domain/intake';
import type { IntakeGuardsPort } from '../domain/ports/intake-guards.port';

/**
 * {@link IntakeGuardsPort} that passes every submit: no bucket is over and no challenge runs. It stands in until the
 * intake buckets and the Turnstile verifier are wired (P3.S4 Task 9, D3410, D3413); test environments only (D3440).
 */
@Injectable()
export class AcceptAllIntakeGuards implements IntakeGuardsPort {
  consumeBuckets(): Promise<readonly IntakeHoldReason[]> {
    return Promise.resolve([]);
  }

  challenge(): Promise<IntakeScreening> {
    return Promise.resolve({ holdReasons: [], signals: [] });
  }
}
