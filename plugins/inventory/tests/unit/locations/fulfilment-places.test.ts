import type { FulfilmentPlacesRegistrar } from '@cod/plugin-order-ops';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DispatchOriginsService } from '../../../application/locations/dispatch-origins.service';
import type { FulfilmentPlacer } from '../../../application/locations/fulfilment-placer.service';
import type { PackagingChooser } from '../../../application/packaging/packaging-chooser.service';
import { FulfilmentPlacesRegistration } from '../../../infrastructure/locations/fulfilment-places.providers';
import { CALLER } from '../../fakes/stock-world';

const ORIGIN = { originId: '9', isAtCarrier: false };

describe('what follows the fulfilment of an order', () => {
  const done: string[] = [];
  let places: Parameters<FulfilmentPlacesRegistrar['register']>[0];
  const told = (what: string) => (_store: unknown, fulfilmentId: string) => {
    done.push(`${what} ${fulfilmentId}`);
    return Promise.resolve();
  };
  beforeEach(() => {
    done.length = 0;
    new FulfilmentPlacesRegistration(
      { take: told('place') } as unknown as FulfilmentPlacer,
      { choose: told('choose packaging') } as unknown as PackagingChooser,
      {} as DispatchOriginsService,
      { register: (registered) => (places = registered) },
      { register: () => undefined },
    ).onModuleInit();
  });

  it('places the units of a sale and chooses its packaging', async () => {
    await places.take(CALLER, '31', ORIGIN);

    expect(done).toEqual(['place 31', 'choose packaging 31']);
  });

  it('moves the units to another origin and keeps the packaging of the sale', async () => {
    await places.changeOrigin(CALLER, '31', ORIGIN);

    expect(done).toEqual(['place 31']);
  });
});
