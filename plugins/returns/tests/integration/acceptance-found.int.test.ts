import { RETURN_ROUTES as R, type ReturnRow } from '@cod/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { RegisteredReturnedStock } from '../../infrastructure/returned-stock.registry';
import { acceptanceKit } from './acceptance-kit';
import { consumerKit } from './consumer-kit';
import { processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(1019);
const dispatching = dispatchKit(suite);
const processing = processKit(dispatching);
const kit = {
  ...dispatching,
  ...returnsKit(suite, dispatching),
  ...consumerKit(suite, dispatching),
  ...acceptanceKit(dispatching),
};

describe('a return short of a paid unit (issue 839)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  it('no longer awaits a paid unit once it is found, and keeps the figures the return was processed with', async () => {
    const { codOrderId } = await kit.aDelivered(3);
    const returnId = await kit.opened(codOrderId, { itemId: await kit.lineOf(codOrderId), quantity: 2 });
    const goods = await processing.goodsOf(codOrderId);
    await processing.processReturn(returnId, { products: [{ ...goods, totalQuantity: 1, damageQuantity: 0 }] });
    await kit.accepted(codOrderId, { kept: await kit.keptOf(codOrderId, 2), cash: 4_000 });
    const resultOf = async () =>
      ((await kit.api().rest('GET', pathOf(R.one, returnId))).body as unknown as ReturnRow).result?.[0];

    const awaited = await resultOf();
    const foundOf = vi
      .spyOn(suite.app.get(RegisteredReturnedStock), 'foundOf')
      .mockResolvedValue(new Map([[awaited?.variantId ?? '', 1]]));
    const found = await resultOf().finally(() => {
      foundOf.mockRestore();
    });

    expect(awaited).toMatchObject({ restockQty: 1, missingQty: 1, short: { paidAwaited: 1 } });
    expect(found).toMatchObject({ restockQty: 1, missingQty: 1 });
    expect(found?.short).toBeUndefined();
  });
});
