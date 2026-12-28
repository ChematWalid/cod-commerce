import type { PreConfirmWarning } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES } from './constants';

export type { PreConfirmWarning } from '@cod/shared';

export type PreConfirmResult =
  | { readonly kind: 'ok' }
  | { readonly kind: 'warn'; readonly message: string; readonly lines: readonly string[] }
  | { readonly kind: 'block'; readonly reason: string };

/** A check another plugin runs before an order is confirmed (D4105); with `warningIfItFails` its failure warns, else it blocks. */
export interface PreConfirmCheck<Ctx, Scope, Order> {
  readonly id: string;
  readonly warningIfItFails?: string;
  check(ctx: Ctx, scope: Scope, order: Order): Promise<PreConfirmResult>;
}

export interface PreConfirmInput<Ctx, Scope, Order> {
  readonly ctx: Ctx;
  readonly scope: Scope;
  readonly order: Order;
}

export interface PreConfirmBlock {
  readonly checkId: string;
  readonly reason: string;
}

export interface PreConfirmOutcome {
  readonly warnings: readonly PreConfirmWarning[];
  readonly blocked?: PreConfirmBlock;
}

export type PreConfirmAnswer =
  | { readonly checkId: string; readonly result: PreConfirmResult['kind'] }
  | { readonly checkId: string; readonly result: 'failed'; readonly failure: string };

export type PreConfirmObserver = (answer: PreConfirmAnswer) => void;

function errorNameAndCodeOf(error: unknown): string {
  if (!(error instanceof Error)) return 'non-error';
  const code: unknown = (error as { code?: unknown }).code;
  return typeof code === 'string' ? `${error.constructor.name} code=${code}` : error.constructor.name;
}

export async function runPreConfirmChecks<Ctx, Scope, Order>(
  checks: readonly PreConfirmCheck<Ctx, Scope, Order>[],
  { ctx, scope, order }: PreConfirmInput<Ctx, Scope, Order>,
  observe: PreConfirmObserver = () => undefined,
): Promise<PreConfirmOutcome> {
  const warnings: PreConfirmWarning[] = [];
  let blocked: PreConfirmBlock | undefined;
  for (const check of checks) {
    const { id: checkId, warningIfItFails } = check;
    try {
      const answer = await check.check(ctx, scope, order);
      observe({ checkId, result: answer.kind });
      if (answer.kind === 'warn') warnings.push({ checkId, message: answer.message, lines: answer.lines });
      if (answer.kind === 'block') blocked ??= { checkId, reason: answer.reason };
    } catch (error: unknown) {
      observe({ checkId, result: 'failed', failure: errorNameAndCodeOf(error) });
      if (warningIfItFails === undefined) {
        blocked ??= { checkId, reason: ORDER_OPS_ERROR_CODES.PRE_CONFIRM_CHECK_FAILED };
      } else warnings.push({ checkId, message: warningIfItFails, lines: [] });
    }
  }
  return blocked === undefined ? { warnings } : { warnings, blocked };
}
