import type { AdministratorService, OrderService, TransactionalConnection } from '@vendure/core';
import { OrderStateTransitionError } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import type { ActionOrder } from '../../domain/ports/order-actions.port';
import type { OrderStoreChannels } from '../../infrastructure/order-store-channels';
import { VendureOrderMoves } from '../../infrastructure/vendure/order-move.adapter';

vi.mock('../../infrastructure/vendure/vendure-order-rows', () => ({ lockOrderRow: () => Promise.resolve() }));
vi.mock('../../infrastructure/settings-activity.adapter', () => ({ administratorIdOf: () => Promise.resolve(1) }));
vi.mock('../../infrastructure/order-store-channels', () => ({
  OrderStoreChannels: vi.fn(),
  actionContextOf: () => ({}),
}));

const NO_SUCH_MOVE = 'Cannot transition Order';
const order = { orderId: '42', storeId: '2', status: 'Confirmed' } as ActionOrder;

const cancelAnswered = (transitionError: string): Promise<void> => {
  const answer = new OrderStateTransitionError({ transitionError, fromState: 'Confirmed', toState: 'Cancelled' });
  const moves = new VendureOrderMoves(
    { transitionToState: () => Promise.resolve(answer) } as unknown as OrderService,
    { onStore: () => Promise.resolve({ translate: () => NO_SUCH_MOVE }) } as unknown as OrderStoreChannels,
    {} as AdministratorService,
    {} as TransactionalConnection,
  );
  return moves.move({} as Parameters<VendureOrderMoves['move']>[0], order, 'Cancelled', {});
};

describe('a move Vendure did not make', () => {
  it.each(['order-ops.parcel-in-doubt', 'order-ops.cancel-fulfilment-first'])('keeps the reason %s', async (code) => {
    await expect(cancelAnswered(code)).rejects.toMatchObject({ code });
  });

  it('is illegal when the process has no such move', async () => {
    await expect(cancelAnswered(NO_SUCH_MOVE)).rejects.toMatchObject({ code: 'order-ops.illegal-transition' });
  });

  it('is a fault that names what broke when anything else failed', async () => {
    await expect(cancelAnswered('column "x" does not exist')).rejects.toThrow(/42.*column "x" does not exist/);
  });
});
