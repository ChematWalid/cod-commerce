import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { type Meter, metrics } from '@opentelemetry/api';
import { type EventBus, Logger, type RequestContext, type VendureEvent } from '@vendure/core';
import { afterEach, expect, it, vi } from 'vitest';
import { PackagingSignals } from '../../../infrastructure/packaging/packaging.signals';

const STORE = { scope: new RequestTenantScope({} as RequestContext, toBusinessId('9')), storeId: '5' };
const BOX = {
  ...{ id: '11', name: 'Small box', unitPrice: 50, lowQuantity: 3, availableQty: 3, damagedQty: 0, archivedAt: null },
};

afterEach(() => {
  vi.restoreAllMocks();
});

it('counts and logs a packaging that became low once its change is committed, without its name or price', async () => {
  const pending: VendureEvent[] = [];
  const counted: unknown[] = [];
  const lines: unknown[] = [];
  let deliver: (event: VendureEvent) => void = () => undefined;
  const createCounter = (name: string) => ({ add: (value: number) => counted.push([name, value]) });
  vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter } as unknown as Meter);
  vi.spyOn(Logger, 'info').mockImplementation((line) => void lines.push(JSON.parse(line)));
  const signals = new PackagingSignals({
    ofType: () => ({ subscribe: (handle: typeof deliver) => void (deliver = handle) }),
    publish: (event: VendureEvent) => Promise.resolve(void pending.push(event)),
  } as unknown as EventBus);
  signals.onApplicationBootstrap();

  await signals.becameLow(STORE, BOX);
  const beforeCommit = [...counted, ...lines];
  pending.forEach(deliver);

  expect(beforeCommit).toEqual([]);
  expect(counted).toEqual([['packaging_low_total', 1]]);
  expect(lines).toEqual([
    {
      event: 'inventory.packaging_low',
      businessId: '9',
      storeId: '5',
      packagingId: '11',
      available: 3,
      lowQuantity: 3,
    },
  ]);
});
