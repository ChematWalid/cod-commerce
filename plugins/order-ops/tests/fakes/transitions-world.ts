import type { SaleableStockCheck } from '@cod/plugin-order-intake';
import type {
  Order,
  OrderService,
  OrderTransitionData,
  RequestContext,
  StockMovementService,
  TransactionalConnection,
} from '@vendure/core';
import { vi } from 'vitest';
import type { OrderMoveRecorder } from '../../infrastructure/vendure/order-move-recorder';
import type { OrderMoveUses } from '../../infrastructure/vendure/order-move-uses';
import { OrderOpsTransitions } from '../../infrastructure/vendure/order-ops-transitions';
import { everyLineHolds } from './held-units';
import { recordingSignals } from './recording-order-signals';

export const ctx = {} as RequestContext;

const held = everyLineHolds(100);

// eslint-disable-next-line max-params -- each argument is one fact of the order, most tests give one
export function fakes(
  saleable = true,
  fulfilmentStates: string[] = [],
  mergedAway = false,
  exchange = false,
  parcelInDoubt = false,
  unsettledParcel = false,
) {
  const stock = { createReleasesForOrderLines: vi.fn(), createAllocationsForOrderLines: vi.fn() };
  const check = { isSaleable: vi.fn().mockResolvedValue(saleable), lockStockOf: vi.fn() };
  const orders = { getOrderFulfillments: vi.fn().mockResolvedValue(fulfilmentStates.map((state) => ({ state }))) };
  const recorder = {
    record: vi.fn(),
    isMergedAway: vi.fn().mockResolvedValue(mergedAway),
    isExchange: vi.fn().mockResolvedValue(exchange),
    hasParcelInDoubt: vi.fn().mockResolvedValue(parcelInDoubt),
    hasUnsettledParcel: vi.fn().mockResolvedValue(unsettledParcel),
  };
  const steps: string[] = [];
  stock.createReleasesForOrderLines.mockImplementation(() => steps.push('stock'));
  const uses = { move: vi.fn((_ctx: unknown, _order: unknown, effect: string) => steps.push(`uses:${effect}`)) };
  const query = { select: () => query, setLock: () => query, where: () => query, getOne: () => steps.push('row') };
  const connection = {
    getRepository: () => ({ createQueryBuilder: () => query, query: held }),
  };
  const { signals, recorded } = recordingSignals();
  const transitions = new OrderOpsTransitions(
    stock as unknown as StockMovementService,
    check as unknown as SaleableStockCheck,
    orders as unknown as OrderService,
    recorder as unknown as OrderMoveRecorder,
    uses as unknown as OrderMoveUses,
    connection as unknown as TransactionalConnection,
    signals,
  );
  return { stock, check, recorder, uses, steps, recorded, transitions };
}

export const dataOf = (...quantities: number[]): OrderTransitionData => ({
  ctx,
  order: { id: 42, lines: quantities.map((quantity, index) => ({ id: index + 1, quantity })) } as unknown as Order,
});
