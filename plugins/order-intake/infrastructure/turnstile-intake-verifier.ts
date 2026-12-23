import {
  type ChallengeOutcome,
  diagnoseSiteverify,
  quietly,
  SITEVERIFY_REASONS,
  type SiteverifyVerdict,
  TURNSTILE_ACTIONS,
} from '@cod/shared';
import { type Counter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import {
  INTAKE_CHALLENGE_TIMEOUT_MS,
  PLATFORM_METER_NAME,
  TURNSTILE_SITEVERIFY_URL,
  TURNSTILE_VERIFICATIONS_METRIC,
} from '../domain/constants';
import type { IntakeChallengePort } from '../domain/ports/intake-guards.port';

const LOG_CONTEXT = 'OrderIntakeTurnstile';
/** A token for another page, flow or store: someone replaying a token, worth a warning but not an alert. */
const MISMATCH_REASONS: readonly string[] = [
  SITEVERIFY_REASONS.hostnameMismatch,
  SITEVERIFY_REASONS.actionMismatch,
  SITEVERIFY_REASONS.cdataMismatch,
];

/** How the intake checks Turnstile tokens: our secret, the challenge page's host and, for a stub, the endpoint. */
export interface IntakeChallengeSettings {
  readonly secretKey: string;
  /** The host of `TURNSTILE_CHALLENGE_URL`, the only host a genuine token reports (#150). */
  readonly hostname: string;
  /** `TURNSTILE_SITEVERIFY_URL`; the provider's own endpoint when absent. */
  readonly siteverifyUrl?: string | undefined;
}

async function readAnswer(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch (error: unknown) {
    Logger.warn(`Turnstile answer is not JSON: ${(error as Error).name}`, LOG_CONTEXT);
    return undefined;
  }
}

/** The provider's failures and our refused secret are errors; a token for another page or store is a warning. */
function logVerdict(status: number, { outcome, reason }: SiteverifyVerdict): void {
  if (outcome === 'unavailable') {
    Logger.error(`Turnstile could not answer (${reason}, status ${String(status)})`, LOG_CONTEXT);
  } else if (reason === SITEVERIFY_REASONS.secretRejected) {
    Logger.error('Turnstile refused our secret key (missing-input-secret or invalid-input-secret)', LOG_CONTEXT);
  } else if (MISMATCH_REASONS.includes(reason)) {
    Logger.warn(`Turnstile token refused: ${reason}`, LOG_CONTEXT);
  }
}

/**
 * {@link IntakeChallengePort} over Turnstile's siteverify (D3412, D3413): a `cod_submit` token passes only for the
 * challenge page's host and the signed store as its `cdata`. The provider gets {@link INTAKE_CHALLENGE_TIMEOUT_MS};
 * a timeout, a network failure or a provider error is `unavailable`, never thrown.
 */
export class TurnstileIntakeVerifier implements IntakeChallengePort {
  readonly enabled = true;
  private checks: Counter | undefined;

  constructor(private readonly settings: IntakeChallengeSettings) {}

  async verify(token: string, storeId: string): Promise<ChallengeOutcome> {
    return this.check(token, storeId);
  }

  private async check(token: string, storeId: string): Promise<ChallengeOutcome> {
    // A timer of our own (not AbortSignal.timeout) so the deadline follows the process clock the tests control.
    const deadline = new AbortController();
    const timer = setTimeout(() => {
      deadline.abort();
    }, INTAKE_CHALLENGE_TIMEOUT_MS);
    try {
      return await this.askProvider(token, storeId, deadline.signal);
    } catch (error: unknown) {
      this.count('unavailable');
      Logger.error(`Turnstile unreachable: ${error instanceof Error ? error.name : typeof error}`, LOG_CONTEXT);
      return 'unavailable';
    } finally {
      clearTimeout(timer);
    }
  }

  private count(result: string): void {
    quietly(() => {
      this.checks ??= metrics
        .getMeter(PLATFORM_METER_NAME)
        .createCounter(TURNSTILE_VERIFICATIONS_METRIC, { description: 'Turnstile checks by surface and result' });
      this.checks.add(1, { surface: 'intake', result });
    });
  }

  private async askProvider(token: string, storeId: string, signal: AbortSignal): Promise<ChallengeOutcome> {
    const { secretKey, hostname, siteverifyUrl } = this.settings;
    const response = await fetch(siteverifyUrl ?? TURNSTILE_SITEVERIFY_URL, {
      method: 'POST',
      body: new URLSearchParams({ secret: secretKey, response: token }),
      signal,
    });
    const expected = { hostname, action: TURNSTILE_ACTIONS.codSubmit, cdata: storeId };
    const verdict = diagnoseSiteverify(response.status, await readAnswer(response), expected);
    logVerdict(response.status, verdict);
    // Our secret refused looks like bot traffic by outcome: counted apart so it can alert.
    this.count(verdict.reason === SITEVERIFY_REASONS.secretRejected ? 'secret_rejected' : verdict.outcome);
    return verdict.outcome;
  }
}

/** {@link IntakeChallengePort} while `TURNSTILE_ENABLED` is off: nothing is checked (D3413). */
export class DisabledIntakeChallenge implements IntakeChallengePort {
  readonly enabled = false;

  verify(): Promise<ChallengeOutcome> {
    return Promise.resolve('unavailable');
  }
}
