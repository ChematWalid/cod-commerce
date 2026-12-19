import { type ClientHistory, clientHistoryQuerySchema } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { ClientHistoryService } from '../../application/client-history/client-history.service';
import { ActionStores } from '../action-stores';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { parseInput } from '../request-body';

/**
 * The client history for both API surfaces: the query parsed by the shared schema, then read as the caller limited to
 * the orders they may list with `orders.view` (D4117), in one tenant transaction.
 */
@Injectable()
export class ClientHistories {
  constructor(
    private readonly histories: ClientHistoryService,
    private readonly stores: ActionStores,
  ) {}

  historyOf(ctx: RequestContext, query: unknown): Promise<ClientHistory> {
    const { orderId, phone } = parseInput(clientHistoryQuerySchema, query);
    return this.stores.run(ctx, P.view, (caller) => this.histories.historyOf(caller, orderId, phone));
  }
}
