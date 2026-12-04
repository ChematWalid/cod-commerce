import type { Provider } from '@nestjs/common';
import { SPAM_GATE } from '../domain/spam-gate';
import type { IntakeChallengePort } from '../domain/ports/intake-guards.port';
import { IntakeRateLimits } from './intake-rate-limits';
import { ORDER_INTAKE_OPTIONS, type OrderIntakePluginOptions } from './plugin-options';
import { SpamGateRegistry } from './spam-gate.registry';
import { DisabledIntakeChallenge, TurnstileIntakeVerifier } from './turnstile-intake-verifier';

/** Injection token of the {@link IntakeChallengePort} the screening asks. */
export const INTAKE_CHALLENGE: unique symbol = Symbol('IntakeChallengePort');

/** The Turnstile check `options` ask for: the siteverify one, or the disabled one while the challenge is off. */
export function intakeChallengeFor({ challenge }: OrderIntakePluginOptions): IntakeChallengePort {
  if (challenge === undefined) return new DisabledIntakeChallenge();
  return new TurnstileIntakeVerifier({
    secretKey: challenge.secretKey,
    hostname: new URL(challenge.challengeUrl).hostname,
    siteverifyUrl: challenge.siteverifyUrl,
  });
}

/** The adapters of the intake's screening (D3410, D3413) and the spam gate registry (D3411, D4501). */
export const INTAKE_SCREENING_ADAPTERS: Provider[] = [
  IntakeRateLimits,
  { provide: INTAKE_CHALLENGE, useFactory: intakeChallengeFor, inject: [ORDER_INTAKE_OPTIONS] },
  SpamGateRegistry,
  { provide: SPAM_GATE, useExisting: SpamGateRegistry },
];
