import type { RequestContext } from '@vendure/core';

type ContextWithSymbols = RequestContext & Record<symbol, unknown>;

/**
 * Vendure keeps a context's transaction under a symbol it does not export, and that symbol is a context's only one;
 * copying it makes `to` run its queries in `from`'s transaction (pattern of tenancy's `share-transaction.ts`, copied
 * as collections-rules does: the tenancy entry does not export it).
 */
export function shareTransaction(from: RequestContext, to: RequestContext): RequestContext {
  for (const key of Object.getOwnPropertySymbols(from)) {
    (to as ContextWithSymbols)[key] = (from as ContextWithSymbols)[key];
  }
  return to;
}
