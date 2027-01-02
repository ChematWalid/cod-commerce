import { acceptanceChangesSql } from '@cod/plugin-order-ops';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { processedReturnsSql } from '../../index';
import { acceptanceKit } from './acceptance-kit';
import { consumerKit } from './consumer-kit';
import { processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(863);
const dispatching = dispatchKit(suite);
const processing = processKit(dispatching);
const kit = {
  ...dispatching,
  ...returnsKit(suite, dispatching),
  ...consumerKit(suite, dispatching),
  ...acceptanceKit(dispatching),
};

const PARAMETERS = { business: '$1', from: '$2', before: '$3' } as const;
const SQL = acceptanceChangesSql({ ...PARAMETERS, processedReturns: processedReturnsSql(PARAMETERS) });
const DAY_MS = 86_400_000;

describe('an acceptance corrected after the range of its order', { timeout: TEST_TIMEOUT_MS }, () => {
  it('changes the day of the delivery and the day its return was processed, for its own business', async () => {
    const { a, b } = suite.fixtures;
    const { codOrderId } = await kit.aDelivered(3);
    await kit.api().asOwner(a);
    const first = await kit.accepted(codOrderId, { kept: await kit.keptOf(codOrderId, 2), cash: 3_000 });
    await processing.cameBack(first.refusedReturnId, 1, codOrderId);
    await kit.set(codOrderId, `"deliveredAt" = "deliveredAt" - INTERVAL '1 day'`);
    const rangeEnd = new Date();
    const changes = async ({ businessId } = a) =>
      (
        await kit
          .api()
          .sql<{ codOrderId: string; kind: string; storeId: string }>(SQL, [
            businessId,
            new Date(rangeEnd.getTime() - 2 * DAY_MS),
            rangeEnd,
          ])
      )
        .filter((row) => row.codOrderId === codOrderId)
        .map(({ kind, storeId }) => [kind, storeId]);
    const before = await changes();

    const body = { kept: await kit.keptOf(codOrderId, 1), cash: 2_000, reason: 'One kept' };
    await kit.accepted(codOrderId, { ...body, seen: first.acceptanceId });

    const change = ['acceptance-changed', a.stores[0].id];
    expect([before, await changes(), await changes(b)]).toEqual([[], [change, change], []]);
  });
});
