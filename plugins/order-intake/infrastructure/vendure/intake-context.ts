import type { RequestContext } from '@vendure/core';

/**
 * The contexts the intake placed a COD payment on (ADR 0009 §12, D3407). Module memory, so no header, input or other
 * plugin can mark one; weak, so a finished request's context is collected with it.
 */
const intakeContexts = new WeakSet<RequestContext>();

/**
 * Marks the intake transaction's context, immediately before the COD payment is added with that same context. Never
 * the request context: `TenantTransaction.run` hands the work a copy.
 */
export function markIntakeContext(ctx: RequestContext): void {
  intakeContexts.add(ctx);
}

/** Whether the intake marked `ctx`: the only context the COD payment method is eligible on. */
export function isIntakeContext(ctx: RequestContext): boolean {
  return intakeContexts.has(ctx);
}
