import type { SpamGateInput, SpamGateVerdict } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { Logger } from '@vendure/core';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { DefaultSpamGate, type SpamGate } from '../domain/spam-gate';

/**
 * The intake's {@link SpamGate} (D4501): it asks the evaluator a sibling plugin registered in its `onModuleInit` (the
 * spam plugin), else the P3 {@link DefaultSpamGate}. Nest cannot override another module's provider and the plugins
 * may not import each other both ways, so the spam plugin registers here. One slot: a second evaluator is refused.
 */
@Injectable()
export class SpamGateRegistry implements SpamGate, OnApplicationBootstrap {
  private readonly fallback = new DefaultSpamGate();
  private evaluator: SpamGate | undefined;

  /** Sets the evaluator every intake asks. @throws when one is registered already. */
  register(evaluator: SpamGate): void {
    if (this.evaluator !== undefined) throw new Error('A spam gate evaluator is already registered');
    this.evaluator = evaluator;
  }

  /** Whether an evaluator registered. */
  registered(): boolean {
    return this.evaluator !== undefined;
  }

  evaluate(ctx: OperationContext, input: SpamGateInput): Promise<SpamGateVerdict> {
    return (this.evaluator ?? this.fallback).evaluate(ctx, input);
  }

  /** Says at boot which gate the intake asks, so a missing spam plugin is visible in the log. */
  onApplicationBootstrap(): void {
    const gate = this.registered()
      ? 'the registered spam evaluator'
      : 'the P3 screening gate (no evaluator registered)';
    Logger.info(`Order intake asks ${gate}`, 'OrderIntakeSpamGate');
  }
}
