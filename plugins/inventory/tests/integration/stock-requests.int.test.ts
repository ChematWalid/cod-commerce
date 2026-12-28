import { randomUUID } from 'node:crypto';
import { INVENTORY_ROUTES as R } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { pathOf, type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { stockApiKit } from './stock-api-kit';
import { stockSuite } from './stock-kit';

const suite = stockSuite(1022);
const kit = dispatchKit(suite);
const stock = stockApiKit(kit);

interface Item {
  readonly id: string;
  readonly variantId: string;
}
type Send = (item: Item, units: number, key?: string) => Promise<RestAnswer>;

const ROUTES: readonly (readonly [string, Send])[] = [
  ['batch', ({ variantId }, quantity, key) => stock.batch([{ variantId, quantity }], key)],
  ['add', ({ id }, quantity, key) => stock.add(id, { quantity }, key)],
  ['adjust', ({ id }, delta, key) => stock.adjust(id, { delta, reason: 'correction' }, key)],
];

describe('a stock request sent more than once', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  const b = () => suite.fixtures.b;
  const anItem = async (title: string): Promise<Item> => {
    const { variantId } = await stock.productOf(title);
    const { id } = await stock.counted({ variantId, quantity: 5 });
    return { id, variantId };
  };

  beforeAll(async () => {
    await stock.asOwnerOf(a());
  });

  it.each(ROUTES)('%s: counts once, one after the other and at once, and answers the item', async (name, send) => {
    const item = await anItem(`Sent again: ${name}`);
    const [key, together] = [randomUUID(), randomUUID()];

    const first = await send(item, 2, key);
    const again = await send(item, 2, key);
    const both = await Promise.all([send(item, 3, together), send(item, 3, together)]);

    expect([first, again, ...both].map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    expect(again.body).toEqual(first.body);
    expect(both[0].body).toEqual(both[1].body);
    expect((await stock.journalOf(item.variantId)).map(({ quantity }) => quantity)).toEqual([5, 2, 3]);
  });

  it.each(ROUTES)('%s: refuses a key of another body or none at all, and writes nothing', async (name, send) => {
    const item = await anItem(`Refused key: ${name}`);
    const key = randomUUID();
    await send(item, 2, key);
    const before = await stock.writtenIn(a());

    const other = await send(item, 3, key);
    const notAKey = await send(item, 3, 'twice');

    expect([other.status, other.body['code']]).toEqual([422, 'inventory.idempotency-key-reused']);
    expect([notAKey.status, notAKey.body['code']]).toEqual([400, 'inventory.idempotency-key-required']);
    expect(await stock.writtenIn(a())).toEqual(before);
  });

  it('refuses the same key on another item or route', async () => {
    const [item, second] = [await anItem('One item'), await anItem('Another item')];
    const key = randomUUID();
    await stock.add(item.id, { quantity: 2 }, key);

    const onAnother = await stock.add(second.id, { quantity: 2 }, key);
    const byBatch = await stock.batch([{ variantId: item.variantId, quantity: 2 }], key);

    expect([onAnother.status, byBatch.status]).toEqual([422, 422]);
  });

  it('takes a key again after the request that brought it was refused', async () => {
    const item = await anItem('Refused before');
    const key = randomUUID();

    const refused = await stock.adjust(item.id, { delta: -6, reason: 'correction' }, key);
    const corrected = await stock.adjust(item.id, { delta: -5, reason: 'correction' }, key);

    expect([refused.status, corrected.status]).toEqual([409, 200]);
  });

  it('lets another business use the same key', async () => {
    const key = randomUUID();
    const ofA = await anItem('Key of A');
    await stock.add(ofA.id, { quantity: 1 }, key);
    await stock.asOwnerOf(b());
    const ofB = await anItem('Key of B');

    const answer = await stock.add(ofB.id, { quantity: 1 }, key);
    await stock.asOwnerOf(a());

    expect([answer.status, answer.body['onHand']]).toEqual([200, 6]);
    expect((await stock.journalOf(ofA.variantId)).map(({ quantity }) => quantity)).toEqual([5, 1]);
  });

  it('asks no key to edit an item or to stop counting', async () => {
    const { id } = await anItem('No key');

    const edited = await kit.api().rest('PATCH', pathOf(R.one, id), { lowQuantity: 1 });
    const stopped = await kit.api().rest('POST', pathOf(R.stopCounting, id), {});

    expect([edited.status, stopped.status]).toEqual([200, 204]);
  });

  it('cannot be stored without the hash of its body', async () => {
    const storing = kit.api().sql(
      `INSERT INTO inventory_event_key (id, "businessId", "storeId", "eventKey", "receivedAt")
         VALUES (1, $1, $2, 'request:1', now())`,
      [a().businessId, a().stores[0].id],
    );

    await expect(storing).rejects.toMatchObject({ driverError: { code: '23514' } });
  });
});
