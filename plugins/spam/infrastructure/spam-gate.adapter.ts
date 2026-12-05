import type { OperationContext, SpamGate } from '@cod/plugin-order-intake';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import type { SpamGateInput, SpamGateVerdict } from '@cod/shared';
import { SpanStatusCode, trace } from '@opentelemetry/api';
import type { RequestContext } from '@vendure/core';
import type { SpamEvaluator } from '../application/spam-evaluator';
import { SPAM_TRACER_NAME } from '../domain/constants';
import { type OtelSpamSignals, secondsSince } from './spam-signals';

/**
 * Order-intake's {@link SpamGate} answered by the {@link SpamEvaluator} (D4501): the intake's context becomes the
 * tenant scope of the submit's business, so the evaluator's reads join it and name that business only (ADR 0002).
 * Each evaluation runs in a `spam.gate.evaluate` span (its verdict only, no ids) and is counted and timed.
 */
export class SpamGateAdapter implements SpamGate {
  constructor(
    private readonly evaluator: SpamEvaluator,
    private readonly signals: Pick<OtelSpamSignals, 'gateEnded'>,
  ) {}

  evaluate(ctx: OperationContext, input: SpamGateInput): Promise<SpamGateVerdict> {
    // The intake brands its Vendure context opaque for its inner layers; this adapter is the outer edge that unwraps it.
    const tenant = new RequestTenantScope(ctx as unknown as RequestContext, input.scope.businessId);
    return trace.getTracer(SPAM_TRACER_NAME).startActiveSpan('spam.gate.evaluate', async (span) => {
      const started = performance.now();
      try {
        const verdict = await this.evaluator.evaluate(tenant, input);
        this.signals.gateEnded(verdict, secondsSince(started));
        span.setAttribute('spam.verdict', verdict.verdict);
        return verdict;
      } catch (error: unknown) {
        this.signals.gateEnded(null, secondsSince(started));
        span.setStatus({ code: SpanStatusCode.ERROR });
        throw error;
      } finally {
        span.end();
      }
    });
  }
}
