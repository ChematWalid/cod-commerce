import { ORDER_OPS_ERROR_CODES } from './constants';

/** What one pre-confirm check answers: let the confirm through, warn the agent about some lines, or refuse it. */
export type PreConfirmResult =
  | { readonly kind: 'ok' }
  | { readonly kind: 'warn'; readonly message: string; readonly lines: readonly string[] }
  | { readonly kind: 'block'; readonly reason: string };

/**
 * A check another plugin runs before an order is confirmed (D4105), e.g. the P6.S1 stock check. The port is generic
 * so the domain names no framework type: the application binds `Ctx`, `Scope` and `Order`.
 */
export interface PreConfirmCheck<Ctx, Scope, Order> {
  readonly id: string;
  check(ctx: Ctx, scope: Scope, order: Order): Promise<PreConfirmResult>;
}

/** The confirm the checks look at. */
export interface PreConfirmInput<Ctx, Scope, Order> {
  readonly ctx: Ctx;
  readonly scope: Scope;
  readonly order: Order;
}

/** A warning that rides in the confirm response, with the check that raised it. */
export interface PreConfirmWarning {
  readonly checkId: string;
  readonly message: string;
  readonly lines: readonly string[];
}

/**
 * Why the confirm is refused. A check that failed blocks with {@link ORDER_OPS_ERROR_CODES.PRE_CONFIRM_CHECK_FAILED}
 * and its error's class name and code in `failure` (never the message), for the caller to log.
 */
export interface PreConfirmBlock {
  readonly checkId: string;
  readonly reason: string;
  readonly failure?: string;
}

/** Every warning, and the block that refuses the confirm when there is one. */
export interface PreConfirmOutcome {
  readonly warnings: readonly PreConfirmWarning[];
  readonly blocked?: PreConfirmBlock;
}

/** Runs one check; a throw or rejection becomes a block, so a broken check never lets a confirm through silently. */
async function settle<Ctx, Scope, Order>(
  check: PreConfirmCheck<Ctx, Scope, Order>,
  { ctx, scope, order }: PreConfirmInput<Ctx, Scope, Order>,
): Promise<PreConfirmResult | PreConfirmBlock> {
  try {
    return await check.check(ctx, scope, order);
  } catch (error) {
    return { checkId: check.id, reason: ORDER_OPS_ERROR_CODES.PRE_CONFIRM_CHECK_FAILED, failure: failureOf(error) };
  }
}

/** An error's class name and string `code`: a message may quote buyer values (a phone in a driver error), so never it. */
function failureOf(error: unknown): string {
  if (!(error instanceof Error)) return 'non-error';
  const code: unknown = (error as { code?: unknown }).code;
  return typeof code === 'string' ? `${error.constructor.name} code=${code}` : error.constructor.name;
}

/** Told what each check answered (`failed` is a check that threw), in registration order. */
export type PreConfirmObserver = (checkId: string, result: 'ok' | 'warn' | 'block' | 'failed') => void;

/**
 * Runs every check at once and reads the answers in registration order: warnings accumulate and the first block wins.
 * No check means the confirm goes through. `observe` hears every answer, not only the winning block.
 */
export async function runPreConfirmChecks<Ctx, Scope, Order>(
  checks: readonly PreConfirmCheck<Ctx, Scope, Order>[],
  input: PreConfirmInput<Ctx, Scope, Order>,
  observe: PreConfirmObserver = () => undefined,
): Promise<PreConfirmOutcome> {
  const answers = await Promise.all(checks.map((check) => settle(check, input)));
  const warnings: PreConfirmWarning[] = [];
  let blocked: PreConfirmBlock | undefined;
  answers.forEach((answer, index) => {
    const checkId = checks[index]?.id ?? '';
    observe(checkId, 'checkId' in answer ? 'failed' : answer.kind);
    if ('checkId' in answer) blocked ??= answer;
    else if (answer.kind === 'warn') warnings.push({ checkId, message: answer.message, lines: answer.lines });
    else if (answer.kind === 'block') blocked ??= { checkId, reason: answer.reason };
  });
  return blocked === undefined ? { warnings } : { warnings, blocked };
}
