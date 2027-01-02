import { IdempotencyKeyReusedError } from '../domain/errors';
import type { StockCaller, StockDeskPorts, StockRequest } from '../domain/ports/stock-desk.port';

type RequestPorts = Pick<StockDeskPorts, 'requests'>;

export async function claimRequest(
  { requests }: RequestPorts,
  caller: StockCaller,
  request: StockRequest,
): Promise<{ readonly id: string; readonly isRepeated: boolean }> {
  const { id, claim } = await requests.claim(caller, request);
  if (claim === 'reused') throw new IdempotencyKeyReusedError();
  return { id, isRepeated: claim === 'repeated' };
}

export async function isRepeated(ports: RequestPorts, caller: StockCaller, request: StockRequest): Promise<boolean> {
  return (await claimRequest(ports, caller, request)).isRepeated;
}
