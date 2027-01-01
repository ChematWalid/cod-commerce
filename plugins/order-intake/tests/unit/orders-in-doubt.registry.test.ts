import { orderListQuerySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { listFilterOf } from '../../domain/cod-order-list-filter';
import { OrdersInDoubtRegistry } from '../../infrastructure/orders-in-doubt.registry';

describe('the orders whose parcel is in doubt', () => {
  it('are none until the plugin that owns the parcels registers them, once', () => {
    const registry = new OrdersInDoubtRegistry();
    const before = registry.idsSql(':business');
    registry.register((businessIdSql) => `parcels of ${businessIdSql}`);

    expect(before).toContain('WHERE FALSE');
    expect(registry.idsSql(':business')).toBe('parcels of :business');
    expect(() => {
      registry.register(() => '');
    }).toThrow('already registered');
  });

  it('are asked for by the list only when its query names them', () => {
    const askedBy = (query: object) =>
      listFilterOf(orderListQuerySchema.parse(query), { now: new Date() }).hasParcelInDoubt;

    expect([askedBy({ parcel: 'in-doubt' }), askedBy({})]).toEqual([true, undefined]);
  });
});
