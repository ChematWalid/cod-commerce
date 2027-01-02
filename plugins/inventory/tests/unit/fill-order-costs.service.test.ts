import { fillOrderCostsBodySchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { FillOrderCostsService } from '../../application/fill-order-costs.service';
import type { FillableCosts } from '../../domain/ports/order-costs.port';
import { RequestKeys } from '../fakes/request-keys';
import { CALLER } from '../fakes/stock-world';

const AT = new Date('2027-01-02T10:00:00Z');
const PRICE = { unitCost: 900, seen: 2 };
const OF_GOODS = { variantId: '42', ...PRICE };

interface Gaps {
  readonly missing?: number | null;
  readonly onLock?: number | null;
}

function filling({ missing = 2, onLock = missing }: Gaps = {}) {
  const calls: unknown[][] = [];
  const costsOf = (kind: string): FillableCosts => {
    let gaps = missing;
    const noted = (...call: unknown[]): Promise<void> => Promise.resolve(void calls.push([kind, ...call]));
    return {
      lock: (_caller, id) => {
        gaps = onLock;
        return noted('lock', id);
      },
      find: () => Promise.resolve(gaps === null ? null : { name: 'Kaftan', missing: gaps }),
      fill: (_store, costs) => noted('fill', costs),
      tell: (_caller, filled) => noted('tell', filled),
    };
  };
  const requests = new RequestKeys('');
  const ports = { requests, goods: costsOf('goods'), packaging: costsOf('packaging'), now: () => AT };
  const service = new FillOrderCostsService(ports);
  return { calls, request: requests.fresh(), fill: service.fill.bind(service) };
}

describe('filling in a missing buy price', () => {
  it.each([
    ['goods', '42', OF_GOODS],
    ['packaging', '51', { packagingId: '51', ...PRICE }],
  ])('locks the %s, sets the price, then tells who did it', async (kind, id, body) => {
    const { calls, request, fill } = filling();

    await fill(CALLER, fillOrderCostsBodySchema.parse(body), request);

    expect(calls).toEqual([
      [kind, 'lock', id],
      [kind, 'fill', { id, unitCost: 900, filledAt: AT }],
      [kind, 'tell', { id, name: 'Kaftan' }],
    ]);
  });

  it('does it once for a request sent twice', async () => {
    const { calls, request, fill } = filling();

    await fill(CALLER, OF_GOODS, request);
    await fill(CALLER, OF_GOODS, request);

    expect(calls.filter(([, call]) => call === 'fill')).toHaveLength(1);
  });

  it.each([
    ['more', 3],
    ['nothing', 0],
  ])('refuses when %s lacks a price once it holds the lock', async (_case, onLock) => {
    const { calls, request, fill } = filling({ onLock });

    await expect(fill(CALLER, OF_GOODS, request)).rejects.toMatchObject({ code: 'inventory.order-costs-changed' });

    expect(calls).toEqual([['goods', 'lock', '42']]);
  });

  it('locks nothing of what the store never sold or lost', async () => {
    const { calls, request, fill } = filling({ missing: null });

    await expect(fill(CALLER, OF_GOODS, request)).rejects.toMatchObject({ code: 'inventory.order-costs-not-found' });

    expect(calls).toEqual([]);
  });
});
