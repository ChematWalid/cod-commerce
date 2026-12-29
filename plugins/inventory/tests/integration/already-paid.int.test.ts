import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { stockApiKit } from './stock-api-kit';
import { stockSuite } from './stock-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = stockSuite(934);
const kit = dispatchKit(suite);
const stock = stockApiKit(kit);
const reads = stockReadsKit(kit);

interface Item {
  readonly id: string;
  readonly variantId: string;
}
type Send = (item: Item, choice: object, key?: string) => Promise<RestAnswer>;

const ROUTES: readonly (readonly [string, Send])[] = [
  ['batch', ({ variantId }, choice, key) => stock.batch([{ variantId, quantity: 2 }], key, choice)],
  ['add', ({ id }, choice, key) => stock.add(id, { quantity: 2, ...choice }, key)],
  ['adjust', ({ id }, choice, key) => stock.adjust(id, { delta: 2, reason: 'received', ...choice }, key)],
];
const PAID = { isAlreadyPaid: true };

describe('goods the merchant already paid for', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  const b = () => suite.fixtures.b;
  const anItem = async (title: string, more: object = { price: 900 }): Promise<Item> => {
    const { variantId } = await stock.productOf(title);
    const { id } = await stock.counted({ variantId, quantity: 5, ...more });
    return { id, variantId };
  };
  const storedAndTold = async ({ variantId }: Item) =>
    (
      await kit.api().sql<{ stored: boolean; told: unknown }>(
        `SELECT movement."isAlreadyPaid" AS stored, event.payload->'isAlreadyPaid' AS told
           FROM inventory_movement movement JOIN outbox_event event
             ON event.topic = 'stock.movement_recorded' AND event.payload->>'movementId' = movement.id::text
          WHERE movement."variantId" = $1 ORDER BY movement."recordedAt", movement.id`,
        [variantId],
      )
    ).map(({ stored, told }) => [stored, told]);

  beforeAll(async () => {
    await stock.asOwnerOf(a());
  });

  it.each(ROUTES)(
    '%s: stores the choice, tells finance the same, and takes no choice as unpaid',
    async (name, send) => {
      const item = await anItem(`Choices: ${name}`);

      const answers = [await send(item, {}), await send(item, { isAlreadyPaid: false }), await send(item, PAID)];

      expect(answers.map(({ status, body }) => [status, 'code' in body])).toEqual(answers.map(() => [200, false]));
      expect(await storedAndTold(item)).toEqual([
        [false, false],
        [false, false],
        [false, false],
        [true, true],
      ]);
      expect((await stock.journalOf(item.variantId)).map(({ unitCost }) => unitCost)).toEqual([900, 900, 900, 900]);
    },
  );

  it.each(ROUTES)(
    '%s: says the same when sent again, and refuses the key with the other choice',
    async (name, send) => {
      const item = await anItem(`Again: ${name}`);
      const key = randomUUID();

      const answers = [await send(item, PAID, key), await send(item, PAID, key), await send(item, {}, key)];

      expect(answers.map(({ status }) => status)).toEqual([200, 200, 422]);
      expect(answers[2]?.body['code']).toBe('inventory.idempotency-key-reused');
      expect(await storedAndTold(item)).toEqual([
        [false, false],
        [true, true],
      ]);
    },
  );

  it.each(ROUTES)('%s: refuses a choice that is neither yes nor no', async (name, send) => {
    const item = await anItem(`No word: ${name}`);

    const answers = [await send(item, { isAlreadyPaid: null }), await send(item, { isAlreadyPaid: 'yes' })];

    expect(answers.map(({ status, body }) => [status, body['code']])).toEqual(
      answers.map(() => [422, 'inventory.invalid-input']),
    );
  });

  it('is one choice for a first count of several variants, and only a first count buys', async () => {
    const [one, two] = [await stock.productOf('First of two'), await stock.productOf('Second of two')];
    const rows = [one, two].map(({ variantId }) => ({ variantId, quantity: 3, price: 700 }));

    const answer = await stock.batch(rows, undefined, PAID);
    const [item] = answer.body['items'] as [Item];
    await stock.stop(item.id);
    await stock.batch([{ variantId: item.variantId, quantity: 3 }], undefined, PAID);

    expect(await storedAndTold(item)).toEqual([
      [true, true],
      [false, false],
    ]);
    const other = [one, two].find(({ variantId }) => variantId !== item.variantId);
    expect(await storedAndTold({ id: '', variantId: other?.variantId ?? '' })).toEqual([[true, true]]);
  });

  it.each(ROUTES)('%s: counts the saved price when the request brings none', async (name, send) => {
    const item = await anItem(`Saved price: ${name}`);

    await send(item, PAID);

    expect((await storedAndTold(item)).at(-1)).toEqual([true, true]);
    expect((await stock.journalOf(item.variantId)).at(-1)).toMatchObject({ quantity: 2, unitCost: 900 });
  });

  it.each(ROUTES)('%s: stores no choice where no price would be booked', async (name, send) => {
    const item = await anItem(`No price: ${name}`, {});

    const answer = await send(item, PAID);

    expect(answer.status, answer.text).toBe(200);
    expect((await storedAndTold(item)).at(-1)).toEqual([false, false]);
  });

  it('is refused on an adjustment that receives nothing, which writes nothing', async () => {
    const { id } = await anItem('Corrected');
    const before = await stock.writtenIn(a());

    const refused = await stock.adjust(id, { delta: 2, reason: 'correction', ...PAID });

    expect([refused.status, refused.body['code']]).toEqual([422, 'inventory.already-paid-not-received']);
    expect(await stock.writtenIn(a())).toEqual(before);
  });

  it('shows in the history only to a member who may see buy prices', async () => {
    const item = await anItem('In the history');
    await stock.add(item.id, { quantity: 1, ...PAID });
    const { variantId } = item;

    const seen = await reads.history({ variantId });
    await kit.api().asMember(a(), ['inventory.stock.view']);
    const hidden = await reads.history({ variantId });
    await stock.asOwnerOf(a());

    expect(seen.items.map(({ isAlreadyPaid }) => isAlreadyPaid)).toEqual([true, false]);
    expect(hidden.items).toHaveLength(2);
    expect(JSON.stringify(hidden)).not.toContain('isAlreadyPaid');
  });

  it("is neither written on nor read from another business's stock", async () => {
    const item = await anItem('Of business A');
    const before = await stock.writtenIn(a());
    await stock.asOwnerOf(b());

    const answers = [];
    for (const [, send] of ROUTES) answers.push((await send(item, PAID)).status);
    const { items } = await reads.history({ variantId: item.variantId });
    await stock.asOwnerOf(a());

    expect([answers, items]).toEqual([[404, 404, 404], []]);
    expect(await stock.writtenIn(a())).toEqual(before);
  });
});
