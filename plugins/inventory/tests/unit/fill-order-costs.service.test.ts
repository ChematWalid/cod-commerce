import { describe, expect, it } from 'vitest';
import { FillOrderCostsService } from '../../application/fill-order-costs.service';
import type { FilledCosts, SoldVariant } from '../../domain/ports/order-costs.port';
import type { StockActivity } from '../../domain/ports/stock-desk.port';
import { RequestKeys } from '../fakes/request-keys';
import { CALLER } from '../fakes/stock-world';

const AT = new Date('2027-01-02T10:00:00Z');
const BODY = { variantId: '42', unitCost: 900, seen: 2 };

function filling({ sold = 2, onLock = sold }: { sold?: number | null; onLock?: number | null } = {}) {
  const calls: string[] = [];
  const filled: FilledCosts[] = [];
  const activities: StockActivity[] = [];
  const requests = new RequestKeys('');
  let orders = sold;
  const service = new FillOrderCostsService({
    requests,
    shelf: {
      lock: (_scope, ids) => {
        calls.push(`lock ${ids.join()}`);
        orders = onLock;
        return Promise.resolve(new Set<string>());
      },
    },
    costs: {
      soldIn: (): Promise<SoldVariant | null> =>
        Promise.resolve(orders === null ? null : { name: 'Kaftan', ordersWithoutCost: orders }),
      fill: (_store, costs) => {
        calls.push('fill');
        filled.push(costs);
        return Promise.resolve();
      },
    },
    activity: { record: (_caller, activity) => Promise.resolve(void activities.push(activity)) },
    now: () => AT,
  });
  return { calls, filled, activities, request: requests.fresh(), fill: service.fill.bind(service) };
}

describe('completing orders without a buy price', () => {
  it('sets the price once the stock of the variant is locked, and says so without the amount', async () => {
    const { calls, filled, activities, request, fill } = filling();

    await fill(CALLER, BODY, request);

    expect(calls).toEqual(['lock 42', 'fill']);
    expect(filled).toEqual([{ variantId: '42', unitCost: 900, filledAt: AT }]);
    expect(activities).toEqual([
      {
        action: 'inventory.order-costs.filled',
        variant: { variantId: '42', name: 'Kaftan' },
        summary: 'Buy price set on past orders: Kaftan',
      },
    ]);
  });

  it('does it once for a request sent twice', async () => {
    const { filled, request, fill } = filling();

    await fill(CALLER, BODY, request);
    await fill(CALLER, BODY, request);

    expect(filled).toHaveLength(1);
  });

  it('refuses when another order was sent while it waited for the stock', async () => {
    const { filled, request, fill } = filling({ onLock: 3 });

    await expect(fill(CALLER, BODY, request)).rejects.toMatchObject({ code: 'inventory.order-costs-changed' });

    expect(filled).toEqual([]);
  });

  it('locks nothing of a variant the store never sold', async () => {
    const { calls, request, fill } = filling({ sold: null });

    await expect(fill(CALLER, BODY, request)).rejects.toMatchObject({ code: 'inventory.order-costs-not-found' });

    expect(calls).toEqual([]);
  });
});
