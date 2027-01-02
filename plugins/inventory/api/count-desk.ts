import type { StockCountView } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { CountQuestions } from '../application/count-questions.service';
import { CountRefusedError } from '../domain/errors';
import { CountTelemetry } from '../domain/ports/count-telemetry.port';
import { StockDesk } from './stock-desk';

interface CountedPlace {
  readonly itemId: string;
  readonly locationId?: string | undefined;
}

@Injectable()
export class CountDesk {
  constructor(
    private readonly desk: StockDesk,
    private readonly questions: CountQuestions,
    private readonly signals: CountTelemetry,
  ) {}

  async questionsOf(ctx: RequestContext, place: CountedPlace): Promise<StockCountView> {
    const view = await this.viewOf(ctx, place);
    this.signals.asked(view.questions.length);
    return view;
  }

  async answering<T>(ctx: RequestContext, place: CountedPlace, count: () => Promise<T>): Promise<T> {
    try {
      return await count();
    } catch (error: unknown) {
      if (!(error instanceof CountRefusedError)) throw error;
      if (error.refusal === 'changed') this.signals.changed();
      throw new CountRefusedError(error.refusal, await this.viewOf(ctx, place));
    }
  }

  private viewOf(ctx: RequestContext, place: CountedPlace): Promise<StockCountView> {
    const seesUnits = this.desk.seesLevels(ctx);
    return this.desk.run(ctx, (caller) => this.questions.of(caller, { ...place, seesUnits }));
  }
}
