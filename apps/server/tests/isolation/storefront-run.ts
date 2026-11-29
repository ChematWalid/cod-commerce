import { INTERNAL_AUTH_HEADERS, type InternalSigningKey } from '@cod/shared/internal-auth';
import { type RawResponse, signedHeaders } from '../e2e/support/signed-request';
import type {
  StorefrontCall,
  StorefrontExpectation,
  StorefrontIsolationCase,
  StorefrontPair,
} from './cases/storefront-types';

const OK = 200;
const NOT_FOUND = 404;
const JSON_CONTENT: Readonly<Record<string, string>> = { 'content-type': 'application/json' };

type Answer = Pick<RawResponse, 'status' | 'body'>;

/** The method `call` is sent with: GET unless it names another. */
export const storefrontMethodOf = (call: StorefrontCall): string => call.method ?? 'GET';

/** The body `call` sends and signs: its JSON, or none. */
export const storefrontBodyOf = (call: StorefrontCall): string | undefined =>
  call.body === undefined ? undefined : JSON.stringify(call.body);

/** The headers of `call`: its signature, if any, its JSON content type, then the `x-store-id` it sends beside it. */
export function storefrontHeadersOf(key: InternalSigningKey, call: StorefrontCall): Record<string, string> {
  const { signing } = call;
  const body = storefrontBodyOf(call);
  const signed =
    signing.kind === 'signed'
      ? signedHeaders(
          key,
          { method: storefrontMethodOf(call), path: call.path, body },
          signing.storeId === undefined ? {} : { storeId: signing.storeId },
        )
      : {};
  const content = body === undefined ? {} : JSON_CONTENT;
  const header: Record<string, string> =
    signing.storeHeader === undefined ? {} : { [INTERNAL_AUTH_HEADERS.storeId]: signing.storeHeader };
  return { ...signed, ...content, ...header };
}

const statusFailure = (label: string, answer: Answer, expected: number): string[] =>
  answer.status === expected ? [] : [`${label} ${String(answer.status)}, expected ${String(expected)}`];

/**
 * What a `matches` answer got wrong: both must have the expected status (200 unless it says otherwise) and be equal
 * once each echoed id is swapped for the control's.
 */
function matchFailuresOf(
  expectation: Extract<StorefrontExpectation, { kind: 'matches' }>,
  pair: StorefrontPair,
  answer: Answer,
  control: Answer | undefined,
): string[] {
  if (control === undefined) return ['no control answer'];
  const expected = expectation.status ?? OK;
  const statuses = [
    ...statusFailure('status', answer, expected),
    ...statusFailure('control status', control, expected),
  ];
  if (statuses.length > 0) return statuses;
  const swapped = (expectation.echoes?.(pair) ?? []).reduce(
    (body, [sent, unknown]) => body.replaceAll(JSON.stringify(sent), JSON.stringify(unknown)),
    answer.body,
  );
  return swapped === control.body ? [] : ['answered other than the unknown-id control'];
}

/** What `answer` got wrong against `expectation`, one line per failure; none when it holds. */
export function storefrontFailuresOf(
  expectation: StorefrontExpectation,
  pair: StorefrontPair,
  answer: Answer,
  control?: Answer,
): string[] {
  if (expectation.kind === 'matches') return matchFailuresOf(expectation, pair, answer, control);
  if (expectation.kind === 'refused') {
    const failures = answer.status === NOT_FOUND ? [] : [`status ${String(answer.status)}, expected 404`];
    return answer.body === '' ? failures : [...failures, 'a refusal carried a body'];
  }
  const failures = statusFailure('status', answer, expectation.status ?? OK);
  const missing = expectation.shows(pair).filter((value) => !answer.body.includes(value));
  const leaked = expectation.hides(pair).filter((value) => answer.body.includes(value));
  return [
    ...failures,
    ...missing.map((value) => `missing its own ${JSON.stringify(value)}`),
    ...leaked.map((value) => `leaked ${JSON.stringify(value)}`),
  ];
}

/** One run of a cell: the attacker, what came back, and how often the store guard ran for it. */
export interface StorefrontOutcome {
  readonly case: StorefrontIsolationCase;
  readonly attacker: 'A' | 'B';
  readonly answer: RawResponse;
  readonly guardCalls: number;
  readonly failures: readonly string[];
}

/** How the matrix reaches the server and counts the store guard's runs. */
export interface StorefrontRunner {
  send(call: StorefrontCall): Promise<RawResponse>;
  guardCalls(): number;
}

/**
 * Runs every cell from A against B and from B against A, one at a time so each guard count belongs to one call. A
 * cell that must never reach the guard fails when the guard ran; one that must reach it fails when it did not. A
 * `matches` cell's control is sent after the guard is counted.
 */
export async function runStorefrontMatrix(
  runner: StorefrontRunner,
  cases: readonly StorefrontIsolationCase[],
  holdings: Readonly<Record<'A' | 'B', StorefrontPair['attacker']>>,
): Promise<StorefrontOutcome[]> {
  const outcomes: StorefrontOutcome[] = [];
  for (const testCase of cases) {
    for (const attacker of ['A', 'B'] as const) {
      const pair = { attacker: holdings[attacker], victim: holdings[attacker === 'A' ? 'B' : 'A'] };
      const before = runner.guardCalls();
      const answer = await runner.send(testCase.call(pair));
      const guardCalls = runner.guardCalls() - before;
      const reached = guardCalls > 0;
      const guardFailure = reached === testCase.reachesGuard ? [] : [`store guard ran ${String(guardCalls)} times`];
      const { expect } = testCase;
      const control = expect.kind === 'matches' ? await runner.send(expect.control(pair)) : undefined;
      const failures = [...storefrontFailuresOf(expect, pair, answer, control), ...guardFailure];
      outcomes.push({ case: testCase, attacker, answer, guardCalls, failures });
    }
  }
  return outcomes;
}
