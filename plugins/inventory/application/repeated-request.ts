import { IdempotencyKeyReusedError } from '../domain/errors';
import type { StockCaller, StockDeskPorts, StockRequest } from '../domain/ports/stock-desk.port';

export async function isRepeated(
  { requests }: Pick<StockDeskPorts, 'requests'>,
  caller: StockCaller,
  request: StockRequest,
): Promise<boolean> {
  const claim = await requests.claim(caller, request);
  if (claim === 'reused') throw new IdempotencyKeyReusedError();
  return claim === 'repeated';
}
