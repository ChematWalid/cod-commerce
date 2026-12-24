import { type BulkProcessBody, type BulkProcessResult, RETURN_ERROR_CODES } from '@cod/shared';
import { refusalCodeOf } from '../domain/errors';
import type { ProcessReturnService } from './process-return.service';

/** Processes several returns the same way (D5306). */
export class BulkProcessService<Ctx> {
  constructor(private readonly returns: Pick<ProcessReturnService<Ctx>, 'processWhole'>) {}

  /**
   * Processes each of `ids` in its own transaction, one after the other, and answers each once, in request order. One
   * that fails says its code and stops none of the others; a fault of the server is `returns.internal`, already logged.
   */
  async process(
    ctx: Ctx,
    ids: readonly string[],
    outcome: BulkProcessBody['outcome'],
  ): Promise<{ results: BulkProcessResult[] }> {
    const results: BulkProcessResult[] = [];
    for (const id of ids) {
      results.push(
        await this.returns.processWhole(ctx, id, outcome).then(
          () => ({ id, status: 'done' as const }),
          (error: unknown) => ({
            id,
            status: 'failed' as const,
            code: refusalCodeOf(error) ?? RETURN_ERROR_CODES.INTERNAL,
          }),
        ),
      );
    }
    return { results };
  }
}
