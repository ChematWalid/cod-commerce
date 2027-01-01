import { type BulkStatusResult, bulkStatusBodySchema } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ForbiddenError, Logger, type RequestContext } from '@vendure/core';
import type { OrderActionResult } from '../application/order-actions.service';
import { ORDER_OPS_ERROR_CODES } from '../domain/constants';
import { bulkActionLabelOf } from '../domain/order-signals';
import { ORDER_OPS_METER, type OrderOpsMeter } from '../domain/ports/order-ops-meter.port';
import { isOrderRefusal } from './error-mapping';
import { OrderActions } from './order-actions';
import { parseInput } from './request-body';

const LOG_CONTEXT = 'OrderOpsApi';
const DONE_EVENT = 'order-bulk.done';
const FAULT_EVENT = 'order-bulk.fault';

/**
 * A bulk status change (D4210): each order goes through {@link OrderActions} on its own, in its own transaction, so
 * its permission and reach are checked per order (D4117) and the counter rows never lock across orders (P4.S1). An
 * api class, not an application service: it reuses the api-level action routing.
 */
@Injectable()
export class OrderBulkActions {
  constructor(
    private readonly actions: OrderActions,
    @Inject(ORDER_OPS_METER) private readonly meter: OrderOpsMeter,
  ) {}

  /**
   * Sets `status` on each id, sequentially; `canceled` goes through the cancel action with its reason and note. Answers
   * each id once, in request order; a refused order (a mapped domain error) is `ok: false` with its code, any other
   * fault `ok: false` with `order-ops.bulk-internal`, and neither stops the rest: the orders before it are committed.
   *
   * @throws InvalidInputError for a body breaking `bulkStatusBodySchema`
   */
  async setStatus(ctx: RequestContext, body: unknown): Promise<BulkStatusResult[]> {
    const { ids, status, cancelReasonId, note } = parseInput(bulkStatusBodySchema, body);
    const act =
      status === 'canceled'
        ? (id: string) => this.actions.cancel(ctx, id, { cancelReasonId, note })
        : (id: string) => this.actions.setStatus(ctx, id, { status });
    const results: BulkStatusResult[] = [];
    const action = bulkActionLabelOf(status);
    for (const id of new Set(ids)) {
      const result = await outcomeOf(id, act);
      this.meter.bulkAction(action, result.ok ? 'ok' : 'refused');
      results.push(result);
    }
    const ok = results.filter((result) => result.ok).length;
    // Counts only: ids would let the log join orders to buyers (D3525).
    Logger.info(JSON.stringify({ event: DONE_EVENT, action: status, ok, refused: results.length - ok }), LOG_CONTEXT);
    return results;
  }
}

/** One order's outcome: a refusal becomes its code; any other fault is logged by its class and answered as internal. */
async function outcomeOf(
  id: string,
  act: (id: string) => Promise<Pick<OrderActionResult, 'warnings'>>,
): Promise<BulkStatusResult> {
  try {
    const { warnings } = await act(id);
    return warnings.length === 0 ? { id, ok: true } : { id, ok: true, warnings };
  } catch (error: unknown) {
    if (isOrderRefusal(error)) return { id, ok: false, code: error.code };
    // No store of the caller's allows this change: the same answer as an order in a store out of reach.
    if (error instanceof ForbiddenError) return { id, ok: false, code: ORDER_OPS_ERROR_CODES.ORDER_NOT_FOUND };
    // The class only: a message may quote a buyer's data and the id joins orders to buyers (D3525).
    const errorClass = error instanceof Error ? error.constructor.name : typeof error;
    Logger.error(JSON.stringify({ event: FAULT_EVENT, errorClass }), LOG_CONTEXT);
    return { id, ok: false, code: ORDER_OPS_ERROR_CODES.BULK_INTERNAL };
  }
}
