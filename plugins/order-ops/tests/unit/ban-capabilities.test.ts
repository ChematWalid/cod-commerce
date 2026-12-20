import { orderListQuerySchema, toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { OrderListService } from '../../application/order-list.service';
import type { OrderListPort } from '../../domain/ports/order-list.port';
import { BanCapabilities } from '../../infrastructure/detail/ban-capability.registry';
import { InMemoryOrderOpsMeter } from '../fakes/in-memory-meter';

const A = { businessId: toBusinessId('1') };
const PHONE = '+213555000101';
const failing = new Error('customers is down');

/** A capability that rejects, registered on the real registry. */
function brokenRegistry(meter: InMemoryOrderOpsMeter): BanCapabilities {
  const registry = new BanCapabilities(meter);
  registry.register({ standingsOf: () => Promise.reject(failing) });
  return registry;
}

describe('a failing ban capability (#525)', () => {
  it('answers no standing and counts the failure by surface, the page by default', async () => {
    // Arrange
    const meter = new InMemoryOrderOpsMeter();
    const registry = brokenRegistry(meter);

    // Act
    const page = await registry.standingsOf(A, [PHONE]);
    const list = await registry.standingsOf(A, [PHONE], 'list');

    // Assert
    expect([page.size, list.size]).toEqual([0, 0]);
    expect(meter.standingsFailures).toEqual(['detail:Error', 'list:Error']);
  });

  it('still answers the orders list, its rows without a standing', async () => {
    // Arrange
    const meter = new InMemoryOrderOpsMeter();
    const registry = brokenRegistry(meter);
    const orders: OrderListPort<string> = {
      page: () =>
        Promise.resolve({
          items: [{ id: '101', phoneE164: PHONE }],
          pageInfo: { startCursor: null, endCursor: null, hasNextPage: false, hasPreviousPage: false },
        }),
      counts: () => Promise.reject(new Error('not asked')),
      reachOf: () => 'all',
    };
    const service = new OrderListService(orders, meter, {
      of: (_ctx, phones) => registry.standingsOf(A, phones, 'list'),
    });

    // Act
    const answer = await service.list('ctx', orderListQuerySchema.parse({ wilayaCodes: ['16'] }));

    // Assert
    expect(answer.items).toEqual([{ id: '101', phoneE164: PHONE, standing: null }]);
    expect(meter.standingsFailures).toEqual(['list:Error']);
  });

  it('shows no standing for any phone while no capability is registered', async () => {
    // Act
    const answer = await new BanCapabilities(new InMemoryOrderOpsMeter()).standingsOf(A, [PHONE]);

    // Assert
    expect(answer.size).toBe(0);
  });
});
