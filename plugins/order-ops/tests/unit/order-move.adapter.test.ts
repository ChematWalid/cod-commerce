import type { AdministratorService, OrderService, TransactionalConnection } from '@vendure/core';
import { OrderStateTransitionError } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import type { ActionOrder } from '../../domain/ports/order-actions.port';
import type { OrderStoreChannels } from '../../infrastructure/order-store-channels';
import { VendureOrderMoves } from '../../infrastructure/vendure/order-move.adapter';
import { noteMoveRefusal } from '../../infrastructure/vendure/order-ops-action.context';

vi.mock('../../infrastructure/vendure/vendure-order-rows', () => ({ lockOrderRow: () => Promise.resolve() }));
vi.mock('../../infrastructure/settings-activity.adapter', () => ({ administratorIdOf: () => Promise.resolve(1) }));
vi.mock('../../infrastructure/order-store-channels', () => ({
  OrderStoreChannels: vi.fn(),
  actionContextOf: () => ({}),
}));

const order = { orderId: '42', storeId: '2', status: 'Confirmed' } as ActionOrder;

const cancelAnswered = ({ message, code, fromState = 'Confirmed' }: Record<string, string | undefined>) => {
  const transitionToState = () => {
    if (code !== undefined) noteMoveRefusal('42', code);
    const answer = { transitionError: message ?? '', fromState, toState: 'Cancelled' };
    return Promise.resolve(new OrderStateTransitionError(answer));
  };
  const moves = new VendureOrderMoves(
    { transitionToState } as unknown as OrderService,
    { onStore: () => Promise.resolve({}) } as unknown as OrderStoreChannels,
    {} as AdministratorService,
    {} as TransactionalConnection,
  );
  return moves.move({} as Parameters<VendureOrderMoves['move']>[0], order, 'Cancelled', {});
};

describe('a move Vendure did not make', () => {
  it('keeps the code of its refusal, whatever language the message is in', async () => {
    const refused = cancelAnswered({ message: 'لم تؤكد شركة التوصيل', code: 'order-ops.parcel-in-doubt' });

    await expect(refused).rejects.toMatchObject({ code: 'order-ops.parcel-in-doubt' });
  });

  it('is illegal from a state that has no such move, though the hook refused it too', async () => {
    const refused = cancelAnswered({ fromState: 'Delivered', code: 'order-ops.order-ended' });

    await expect(refused).rejects.toMatchObject({ code: 'order-ops.illegal-transition' });
  });

  it('is a fault that names what broke when nothing refused it', async () => {
    const failed = cancelAnswered({ message: 'column "x" does not exist' });

    await expect(failed).rejects.toThrow(/42.*column "x" does not exist/);
  });
});
