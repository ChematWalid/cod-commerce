import type { INestApplication } from '@nestjs/common';
import { vi } from 'vitest';
import { TenantIntakeTransaction } from '../../infrastructure/tenant-intake-transaction.adapter';

export function betweenPricingAndPlacing(app: INestApplication, change: () => Promise<unknown>): void {
  const transactions = app.get(TenantIntakeTransaction, { strict: false });
  const run = transactions.run.bind(transactions);
  vi.spyOn(transactions, 'run').mockImplementationOnce(async (ctx, scope, work) => {
    await change();
    return run(ctx, scope, work);
  });
}
