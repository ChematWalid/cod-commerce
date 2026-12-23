import {
  type ChallengeExpectation,
  diagnoseSiteverify,
  quietly,
  SITEVERIFY_REASONS,
  type SiteverifyVerdict,
} from '@cod/shared';
import { type Counter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { AUTH_METER_NAME, CHALLENGE_TIMEOUT_MS, TURNSTILE_VERIFICATIONS_METRIC } from '../domain/constants';
import type { BotChallengeOutcome, BotChallengePort } from '../domain/ports/bot-challenge.port';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const LOG_CONTEXT = 'TurnstileBotChallenge';
/** A token for another page, flow or store: someone replaying a token, worth a warning but not an alert. */
const MISMATCH_REASONS: readonly string[] = [
  SITEVERIFY_REASONS.hostnameMismatch,
  SITEVERIFY_REASONS.actionMismatch,
  SITEVERIFY_REASONS.cdataMismatch,
];

async function readAnswer(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch (error) {
    Logger.warn(`Turnstile answer is not JSON: ${(error as Error).name}`, LOG_CONTEXT);
    return undefined;
  }
}

/** The provider's failures and our refused secret are errors; a token for another page is a warning. */
function logVerdict(status: number, { outcome, reason }: SiteverifyVerdict): void {
  if (outcome === 'unavailable') {
    Logger.error(`Turnstile could not answer (${reason}, status ${String(status)})`, LOG_CONTEXT);
  } else if (reason === SITEVERIFY_REASONS.secretRejected) {
    Logger.error('Turnstile refused our secret key (missing-input-secret or invalid-input-secret)', LOG_CONTEXT);
  } else if (MISMATCH_REASONS.includes(reason)) {
    Logger.warn(`Turnstile token refused: ${reason}`, LOG_CONTEXT);
  }
}

/** Server-side check of a Turnstile response. An outage lets sign-ups through and logs an error (D35). */
export class TurnstileBotChallenge implements BotChallengePort {
  private checks: Counter | undefined;

  /** @param siteverifyUrl where tokens are checked; the provider's own endpoint unless a deployment overrides it */
  constructor(
    private readonly secretKey: string,
    private readonly siteverifyUrl?: string,
  ) {}

  async verify(token: string | undefined, expected: ChallengeExpectation): Promise<BotChallengeOutcome> {
    return this.check(token, expected);
  }

  private async check(token: string | undefined, expected: ChallengeExpectation): Promise<BotChallengeOutcome> {
    if (token === undefined || token === '') {
      this.count('failed');
      return 'failed';
    }
    try {
      return await this.askProvider(token, expected);
    } catch (error) {
      this.count('unavailable');
      Logger.error(`Turnstile unreachable: ${(error as Error).name}`, LOG_CONTEXT);
      return 'unavailable';
    }
  }

  private count(result: string): void {
    quietly(() => {
      this.checks ??= metrics
        .getMeter(AUTH_METER_NAME)
        .createCounter(TURNSTILE_VERIFICATIONS_METRIC, { description: 'Turnstile checks by surface and result' });
      this.checks.add(1, { surface: 'auth', result });
    });
  }

  private async askProvider(token: string, expected: ChallengeExpectation): Promise<BotChallengeOutcome> {
    const response = await fetch(this.siteverifyUrl ?? SITEVERIFY_URL, {
      method: 'POST',
      body: new URLSearchParams({ secret: this.secretKey, response: token }),
      signal: AbortSignal.timeout(CHALLENGE_TIMEOUT_MS),
    });
    const verdict = diagnoseSiteverify(response.status, await readAnswer(response), expected);
    logVerdict(response.status, verdict);
    // Our secret refused looks like bot traffic by outcome: counted apart so it can alert.
    this.count(verdict.reason === SITEVERIFY_REASONS.secretRejected ? 'secret_rejected' : verdict.outcome);
    return verdict.outcome;
  }
}
