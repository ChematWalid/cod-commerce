import type { RequestContext } from '@vendure/core';

export interface DispatchTarget {
  readonly onStore: RequestContext;
  readonly orderId: string;
}

export const refusedBy = (step: string, orderId: string, result: object): Error =>
  new Error(`Vendure refused to ${step} the fulfilment of order ${orderId}: ${JSON.stringify(result)}`);
