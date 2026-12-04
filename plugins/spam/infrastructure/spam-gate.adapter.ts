import type { OperationContext, SpamGate } from '@cod/plugin-order-intake';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import type { SpamGateInput, SpamGateVerdict } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import type { SpamEvaluator } from '../application/spam-evaluator';

/**
 * Order-intake's {@link SpamGate} answered by the {@link SpamEvaluator} (D4501): the intake's context becomes the
 * tenant scope of the submit's business, so the evaluator's reads join it and name that business only (ADR 0002).
 */
export class SpamGateAdapter implements SpamGate {
  constructor(private readonly evaluator: SpamEvaluator) {}

  evaluate(ctx: OperationContext, input: SpamGateInput): Promise<SpamGateVerdict> {
    // The intake brands its Vendure context opaque for its inner layers; this adapter is the outer edge that unwraps it.
    const tenant = new RequestTenantScope(ctx as unknown as RequestContext, input.scope.businessId);
    return this.evaluator.evaluate(tenant, input);
  }
}
