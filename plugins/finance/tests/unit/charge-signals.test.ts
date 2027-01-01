import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { afterEach, expect, it, vi } from 'vitest';
import { ChargeLog } from '../../infrastructure/charges/charge.signals';
import { committingBus, recordedSignals } from '../fakes/signal-recorder';

const SCOPE = new RequestTenantScope({} as RequestContext, toBusinessId('9'));
const FACTS = {
  ...{ kind: 'fee-correction', entryId: '12', aboutEntryId: '11', carrierAccountId: '8' },
  ...{ storeId: '5', codOrderId: '10', parcelId: '71' },
} as const;

afterEach(() => {
  vi.restoreAllMocks();
});

it('logs a corrected charge by its ids, only after the commit', async () => {
  const { lines } = recordedSignals();
  const { bus, commit } = committingBus();
  const signals = new ChargeLog(bus);
  signals.onApplicationBootstrap();

  await signals.corrected(SCOPE, FACTS);
  expect(lines).toEqual([]);
  commit();

  expect(lines).toEqual([{ event: 'finance.charge.corrected', businessId: '9', ...FACTS }]);
});
