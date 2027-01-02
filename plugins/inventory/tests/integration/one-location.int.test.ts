import { DISPATCH_ROUTES, type DispatchOrderView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { dispatchPlacesKit } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockKit } from './stock-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = orderStockSuite(912);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };
const stock = stockApiKit(dispatching);
const reads = stockReadsKit(dispatching);
const { inTransaction } = stockKit(suite, dispatching);
const bookOf = () => suite.app.get(LocationBook);
const { sent } = dispatchPlacesKit({ dispatching, kit: goods, stock, inTransaction, bookOf });

const PLACE_WORDS = /location|transfer|unitsAt/i;

describe('a store with one location', { timeout: TEST_TIMEOUT_MS }, () => {
  const says = ({ status, text }: RestAnswer) => {
    expect(status, text).toBeLessThan(300);
    expect(text).not.toMatch(PLACE_WORDS);
  };

  it('has nothing to choose at dispatch and reads nothing new after dispatch, adjust, return and in history', async () => {
    const { variantId, itemId } = await kit.counted('Only one place');
    const order = await kit.ordered(variantId);

    const asked = await dispatching.api().rest('POST', DISPATCH_ROUTES.orders, { ids: [order.codOrderId] });
    const [choice] = asked.body as unknown as DispatchOrderView[];
    expect(choice?.origins).toHaveLength(1);

    const parcelId = await sent(order);
    await kit.consume(order);
    await kit.hear(parcelId, 'delivered');
    await kit.cameBack(order, 2, { arrived: 2 });
    says(await stock.adjust(itemId, { delta: 1, reason: 'correction' }));

    says(await dispatching.api().rest('GET', DISPATCH_ROUTES.parcel.replace(':id', order.codOrderId)));
    expect(JSON.stringify([await reads.list(), await reads.summary(), await reads.history()])).not.toMatch(PLACE_WORDS);
  });
});
