import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(433);
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...returnsKit(suite, dispatching) };

const ARCHIVE_STORE = 'mutation ($id: String!) { archiveStore(id: $id) { id status } }';
const ARCHIVED = { data: { archiveStore: { status: 'archived' } } };
const refusedWith = (code: string) => ({ errors: [{ extensions: { code } }] });

describe('archiving a store with open orders or returns', { timeout: TEST_TIMEOUT_MS }, () => {
  const archive = async (id: string) =>
    (await kit.api().rest('POST', '/admin-api', { query: ARCHIVE_STORE, variables: { id } })).body;

  it('is refused until they are finished, whatever another store or business has open', async () => {
    const { a, b } = suite.fixtures;
    const [main, second] = a.stores;
    await kit.api().asOwner(a);
    await kit.confirmed(main);
    const order = await kit.confirmed(second);
    const withAnOpenOrder = await archive(second.id);
    await kit.set(order.codOrderId, `status = 'Delivered', "dispatchedAt" = now(), "deliveredAt" = now()`);
    const returnId = await kit.opened(order.codOrderId, { itemId: await kit.lineOf(order.codOrderId), quantity: 1 });
    const withAnOpenReturn = await archive(second.id);
    await kit.api().asOwner(b);
    const foreign = await archive(b.stores[1].id);
    await kit.api().asOwner(a);
    await kit.process(returnId);

    const finished = await archive(second.id);

    expect(withAnOpenOrder).toMatchObject(refusedWith('order-intake.store-has-open-orders'));
    expect(withAnOpenReturn).toMatchObject(refusedWith('returns.store-has-open-returns'));
    expect([foreign, finished]).toMatchObject([ARCHIVED, ARCHIVED]);
  });
});
