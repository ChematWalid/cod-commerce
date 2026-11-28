import type { IntakeHoldReason } from '@cod/shared';
import { IntakeScreeningUnavailableError } from '../domain/errors';
import type { IntakeScreening } from '../domain/intake';
import type { IntakeGuardsPort } from '../domain/ports/intake-guards.port';
import { AcceptAllIntakeGuards } from './accept-all-intake-guards';
import type { OrderIntakePluginOptions } from './plugin-options';

/** Injection token of the {@link IntakeGuardsPort} the intake service screens every submit with. */
export const INTAKE_GUARDS: unique symbol = Symbol('IntakeGuardsPort');

/**
 * {@link IntakeGuardsPort} that refuses every submit before any engine work, so an unscreened public route never
 * places an order, allocates stock or takes a number. It stands wherever the accept-all stand-in was not asked for,
 * the server included, until the buckets and Turnstile are wired (P3.S4 Task 9, D3440).
 */
export class FailClosedIntakeGuards implements IntakeGuardsPort {
  consumeBuckets(): Promise<readonly IntakeHoldReason[]> {
    return Promise.reject(new IntakeScreeningUnavailableError());
  }

  challenge(): Promise<IntakeScreening> {
    return Promise.reject(new IntakeScreeningUnavailableError());
  }
}

/** The guards `options` ask for: the accept-all stand-in for a test environment, else fail closed (D3440). */
export function intakeGuardsFor(options: OrderIntakePluginOptions): IntakeGuardsPort {
  return options.acceptAllScreening === true ? new AcceptAllIntakeGuards() : new FailClosedIntakeGuards();
}
