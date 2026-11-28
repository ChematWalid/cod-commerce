/** `unavailable`: the provider could not answer; each caller decides what that lets through (D35, D3413). */
export type ChallengeOutcome = 'passed' | 'failed' | 'unavailable';

/**
 * What a passing answer must echo back. `hostname` is the challenge page's host, `action` one of
 * `TURNSTILE_ACTIONS`, and `cdata`, when set, the value the widget was rendered with (a COD token binds its store
 * this way, D3412).
 */
export interface ChallengeExpectation {
  readonly hostname: string;
  readonly action: string;
  readonly cdata?: string;
}

/** Why an answer got its outcome, for the adapter's log line; never shown to a visitor. */
export const SITEVERIFY_REASONS = {
  passed: 'passed',
  refused: 'refused',
  secretRejected: 'secret_rejected',
  hostnameMismatch: 'hostname_mismatch',
  actionMismatch: 'action_mismatch',
  cdataMismatch: 'cdata_mismatch',
  serverError: 'server_error',
  unreadable: 'unreadable',
  internalError: 'internal_error',
} as const;

/** One of {@link SITEVERIFY_REASONS}. */
export type SiteverifyReason = (typeof SITEVERIFY_REASONS)[keyof typeof SITEVERIFY_REASONS];

/** An outcome with the reason behind it. */
export interface SiteverifyVerdict {
  readonly outcome: ChallengeOutcome;
  readonly reason: SiteverifyReason;
}

const FIRST_CLIENT_ERROR_STATUS = 400;
const FIRST_SERVER_ERROR_STATUS = 500;
const INTERNAL_ERROR_CODE = 'internal-error';
/** These mean our configuration is wrong, not the visitor's token. */
const SECRET_ERROR_CODES: readonly string[] = ['missing-input-secret', 'invalid-input-secret'];

type AnswerFields = Readonly<Record<string, unknown>>;

const verdict = (outcome: ChallengeOutcome, reason: SiteverifyReason): SiteverifyVerdict => ({ outcome, reason });

function fieldsOf(answer: unknown): AnswerFields | undefined {
  return typeof answer === 'object' && answer !== null && !Array.isArray(answer) ? (answer as AnswerFields) : undefined;
}

function errorCodesOf(fields: AnswerFields): readonly unknown[] {
  const codes = fields['error-codes'];
  return Array.isArray(codes) ? codes : [];
}

/** A success counts only for the flow, page and (when bound) store it was issued for (#150). */
function matchExpectation(fields: AnswerFields, expected: ChallengeExpectation): SiteverifyVerdict {
  if (fields['hostname'] !== expected.hostname) {
    return verdict('failed', SITEVERIFY_REASONS.hostnameMismatch);
  }
  if (fields['action'] !== expected.action) {
    return verdict('failed', SITEVERIFY_REASONS.actionMismatch);
  }
  if (expected.cdata !== undefined && fields['cdata'] !== expected.cdata) {
    return verdict('failed', SITEVERIFY_REASONS.cdataMismatch);
  }
  return verdict('passed', SITEVERIFY_REASONS.passed);
}

/**
 * Reads a Turnstile siteverify answer. Only the provider's own failure (5xx, an unreadable 2xx, `internal-error`)
 * is `unavailable`; a refused token, a refused request or a success for another host, action or store is `failed`.
 *
 * @param status the HTTP status of the answer
 * @param answer the parsed JSON body, or `undefined` when it was not JSON
 */
export function diagnoseSiteverify(status: number, answer: unknown, expected: ChallengeExpectation): SiteverifyVerdict {
  if (status >= FIRST_SERVER_ERROR_STATUS) {
    return verdict('unavailable', SITEVERIFY_REASONS.serverError);
  }
  const fields = fieldsOf(answer);
  if (fields === undefined) {
    const outcome = status < FIRST_CLIENT_ERROR_STATUS ? 'unavailable' : 'failed';
    return verdict(outcome, SITEVERIFY_REASONS.unreadable);
  }
  const codes = errorCodesOf(fields);
  if (codes.includes(INTERNAL_ERROR_CODE)) {
    return verdict('unavailable', SITEVERIFY_REASONS.internalError);
  }
  if (SECRET_ERROR_CODES.some((code) => codes.includes(code))) {
    return verdict('failed', SITEVERIFY_REASONS.secretRejected);
  }
  if (status >= FIRST_CLIENT_ERROR_STATUS || fields['success'] !== true) {
    return verdict('failed', SITEVERIFY_REASONS.refused);
  }
  return matchExpectation(fields, expected);
}

/** The outcome of {@link diagnoseSiteverify} alone. */
export function classifySiteverify(status: number, answer: unknown, expected: ChallengeExpectation): ChallengeOutcome {
  return diagnoseSiteverify(status, answer, expected).outcome;
}
