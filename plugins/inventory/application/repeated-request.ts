import { IdempotencyKeyReusedError } from '../domain/errors';
import type { StockCaller, StockDeskPorts, StockRequest } from '../domain/ports/stock-desk.port';

export async function isRepeated(
  { requests }: Pick<StockDeskPorts, 'requests'>,
  caller: StockCaller,
  request: StockRequest,
): Promise<boolean> {
  const { isFirst, bodyHash } = await requests.claim(caller, request);
  if (!isFirst && bodyHash !== request.bodyHash) throw new IdempotencyKeyReusedError();
  return !isFirst;
}
