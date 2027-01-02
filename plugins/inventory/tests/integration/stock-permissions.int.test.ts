import type { PermissionKey, StockItemView } from '@cod/shared';
import { type BusinessFixture, withoutGenerated } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { stockApiKit } from './stock-api-kit';
import { stockSuite } from './stock-kit';

const suite = stockSuite(1018);
const kit = dispatchKit(suite);
const stock = stockApiKit(kit);

interface Rows {
  readonly id: string;
  readonly variantId: string;
}

interface Route {
  readonly name: string;
  readonly keys: readonly PermissionKey[];
  readonly call: (rows: Rows) => Promise<RestAnswer>;
}

const EVERY_KEY: readonly PermissionKey[] = [
  'inventory.stock.view',
  'inventory.stock.import',
  'inventory.stock.export',
  'inventory.stock.add',
  'inventory.stock.adjust',
  'inventory.stock.stop-counting',
  'inventory.low-stock.edit',
  'inventory.buy-prices',
  'inventory.buy-prices.edit',
];

const ROUTES: readonly Route[] = [
  {
    name: 'batch',
    keys: ['inventory.stock.add'],
    call: ({ variantId }) => stock.batch([{ variantId, quantity: 1 }]),
  },
  { name: 'add', keys: ['inventory.stock.add'], call: ({ id }) => stock.add(id, { quantity: 1 }) },
  {
    name: 'adjust',
    keys: ['inventory.stock.adjust'],
    call: ({ id }) => stock.adjust(id, { delta: 1, reason: 'correction' }),
  },
  { name: 'what a count asks', keys: ['inventory.stock.adjust'], call: ({ id }) => stock.countOf(id) },
  { name: 'edit the price', keys: ['inventory.buy-prices.edit'], call: ({ id }) => stock.edit(id, { price: 7 }) },
  {
    name: 'edit the low level',
    keys: ['inventory.low-stock.edit'],
    call: ({ id }) => stock.edit(id, { lowQuantity: 7 }),
  },
  { name: 'stop counting', keys: ['inventory.stock.stop-counting'], call: ({ id }) => stock.stop(id) },
];

describe('who may change stock', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  const b = () => suite.fixtures.b;
  let rows: Rows;
  let rowsOfB: Rows;

  const seeded = async (business: BusinessFixture, title: string): Promise<Rows> => {
    await stock.asOwnerOf(business);
    const { variantId } = await stock.productOf(title);
    const { id } = await stock.counted({ variantId, quantity: 5, price: 900, lowQuantity: 1 });
    return { id, variantId };
  };
  const refusedWithoutAWrite = async (route: Route, named: Rows, status: number): Promise<RestAnswer> => {
    const before = [await stock.writtenIn(a()), await stock.writtenIn(b())];
    const answer = await route.call(named);
    expect(answer.status, answer.text).toBe(status);
    expect([await stock.writtenIn(a()), await stock.writtenIn(b())]).toEqual(before);
    return answer;
  };

  beforeAll(async () => {
    rows = await seeded(a(), 'Guarded');
    rowsOfB = await seeded(b(), 'Of business B');
  });

  it.each(ROUTES)('$name: refuses a caller who is not signed in', async (route) => {
    await stock.asOwnerOf(a());
    await suite.environment.adminClient.asAnonymousUser();

    await refusedWithoutAWrite(route, rows, 403);
  });

  it.each(ROUTES)('$name: refuses a member with every other stock key', async (route) => {
    const others = EVERY_KEY.filter((key) => !route.keys.includes(key));
    await kit.api().asMember(a(), others);

    await refusedWithoutAWrite(route, rows, 403);
  });

  it.each(ROUTES)('$name: takes a member who holds just its key', async (route) => {
    const own = await seeded(a(), `Just the key: ${route.name}`);
    await kit.api().asMember(a(), route.keys);

    expect((await route.call(own)).status).toBeLessThan(300);
  });

  it.each(ROUTES)("$name: finds nothing of the business's other store", async (route) => {
    await kit.api().asMember(a(), EVERY_KEY, [a().stores[1]]);

    const answer = await refusedWithoutAWrite(route, rows, 404);

    expect(answer.body['code']).toBe('inventory.item-not-found');
  });

  it.each(ROUTES)('$name: refuses a member of the other store on this one', async (route) => {
    await kit.api().asMember(a(), EVERY_KEY, [a().stores[1]]);
    suite.environment.adminClient.setChannelToken(a().stores[0].channelToken);

    await refusedWithoutAWrite(route, rows, 403);
  });

  it.each(ROUTES)('$name: answers another business as for an unknown id', async (route) => {
    await stock.asOwnerOf(a());

    const foreign = await refusedWithoutAWrite(route, rowsOfB, 404);
    const unknown = await route.call({ id: '9007199254740881', variantId: '999999991' });

    expect(foreign.body).toEqual(unknown.body);
  });

  it.each([
    ['a price', { price: 1 }, 'inventory.buy-prices.edit'],
    ['a low level', { lowQuantity: 1 }, 'inventory.low-stock.edit'],
  ] as const)('refuses the whole batch and the add for %s without its key', async (_case, field, key) => {
    await stock.asOwnerOf(a());
    const fresh = await stock.productOf(`Not counted: ${key}`);
    await kit.api().asMember(
      a(),
      EVERY_KEY.filter((held) => held !== key),
    );
    const { variantId, id } = rows;
    const row = { variantId, quantity: 1 };
    const batch = {
      ...ROUTES[0],
      call: () =>
        stock.batch([
          { ...row, variantId: fresh.variantId },
          { ...row, ...field },
        ]),
    };
    const add = { ...ROUTES[1], call: () => stock.add(id, { quantity: 1, ...field }) };

    for (const route of [batch, add]) await refusedWithoutAWrite(route as Route, rows, 403);
  });

  it('needs both keys to set a price and a low level at once', async () => {
    await kit.api().asMember(a(), ['inventory.buy-prices.edit']);

    const both = { name: 'both', keys: [], call: ({ id }: Rows) => stock.edit(id, { price: 8, lowQuantity: 8 }) };

    await refusedWithoutAWrite(both, rows, 403);
  });

  it.each<[string, readonly PermissionKey[], readonly string[]]>([
    ['nothing but the ids', [], []],
    ['the levels', ['inventory.stock.view'], ['allocated', 'damaged', 'lowQuantity', 'onHand', 'sellable']],
    ['the price', ['inventory.buy-prices'], ['price']],
  ])('answers %s to a member who may see no more', async (_case, sight, fields) => {
    await kit.api().asMember(a(), ['inventory.stock.add', 'inventory.buy-prices.edit', ...sight]);

    const answer = await stock.add(rows.id, { quantity: 1, price: 123456 });

    const seen = Object.keys(answer.body as unknown as StockItemView).sort();
    expect(seen).toEqual([...fields, 'id', 'variantId'].sort());
    expect(withoutGenerated(answer.text).includes('123456')).toBe(sight.includes('inventory.buy-prices'));
  });

  it('refuses a write that does not say JSON', async () => {
    await stock.asOwnerOf(a());
    const { adminClient } = suite.environment;
    const url = suite.app.getHttpServer() as { address: () => { port: number } };

    const answer = await adminClient.fetch(`http://localhost:${String(url.address().port)}/inventory/untrack/1`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
    });

    expect(answer.status).toBe(415);
  });
});
