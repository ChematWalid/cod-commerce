import { expect, it } from 'vitest';
import { FixedCostsService } from '../../application/costs/fixed-costs.service';
import { costWorld } from '../fakes/cost-world';
import { CALLER } from '../fakes/wallet-world';

it('saying whether there are fixed costs is kept, and told in the activity log when the answer is new', async () => {
  const { ports, settings, wallets } = costWorld();
  const service = new FixedCostsService(ports);

  await service.tell(CALLER, { none: true });
  expect(wallets.activity).toEqual([]);
  await service.tell(CALLER, { none: false });
  expect(settings.hasNoFixedCosts).toBe(false);
  await service.tell(CALLER, { none: true });

  expect(settings.hasNoFixedCosts).toBe(true);
  expect(wallets.activity).toEqual([
    ['fixed-costs-told', '900'],
    ['fixed-costs-told', '900'],
  ]);
});
