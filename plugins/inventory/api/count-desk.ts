import type { StockCountView } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { CountQuestions } from '../application/count-questions.service';
import { CountRefusedError } from '../domain/errors';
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
  ) {}

  questionsOf(ctx: RequestContext, place: CountedPlace): Promise<StockCountView> {
    const seesUnits = this.desk.seesLevels(ctx);
    return this.desk.run(ctx, (caller) => this.questions.of(caller, { ...place, seesUnits }));
  }

  async answering<T>(ctx: RequestContext, place: CountedPlace, count: () => Promise<T>): Promise<T> {
    try {
      return await count();
    } catch (error: unknown) {
      if (!(error instanceof CountRefusedError)) throw error;
      throw new CountRefusedError(error.refusal, await this.questionsOf(ctx, place));
    }
  }
}
