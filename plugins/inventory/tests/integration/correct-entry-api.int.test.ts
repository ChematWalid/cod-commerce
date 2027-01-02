import { randomUUID } from 'node:crypto';
import { INVENTORY_ROUTES as R, type PermissionKey, type StockEntryView } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { pathOf, type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { stockApiKit } from './stock-api-kit';
import { stockSuite } from './stock-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = stockSuite(870);
const kit = dispatchKit(suite);
const stock = stockApiKit(kit);
const reads = stockReadsKit(kit);

interface Bought {
  readonly variantId: string;
  readonly itemId: string;
  readonly entry: StockEntryView;
}
type EntryKey = Pick<StockEntryView, 'id' | 'recordedAt'>;

const ADJUST: PermissionKey = 'inventory.stock.adjust';

describe('a stock entry corrected over the API', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  const b = () => suite.fixtures.b;
  const linesOf = async (query: Readonly<Record<string, string>>): Promise<readonly StockEntryView[]> =>
    (await reads.history(query)).items;
  const theOnly = (lines: readonly StockEntryView[]): StockEntryView => {
    const [line] = lines;
    if (line === undefined || lines.length > 1) throw new Error(`${String(lines.length)} entries instead of one`);
    return line;
  };
  const bought = async (title: string): Promise<Bought> => {
    const { variantId } = await stock.productOf(title);
    const { id: itemId } = await stock.counted({ variantId, quantity: 100, price: 400 });
    return { variantId, itemId, entry: theOnly(await linesOf({ variantId })) };
  };
  const correct = ({ id, recordedAt }: EntryKey, units: number, key?: string): Promise<RestAnswer> =>
    stock.correctEntry(id, { recordedAt, units }, key);
  const saying = ({ status, body }: RestAnswer) => [status, body['code']];
  const withoutAWrite = async (ask: () => Promise<RestAnswer>): Promise<RestAnswer> => {
    const before = [await stock.writtenIn(a()), await stock.writtenIn(b())];
    const answer = await ask();
    expect([await stock.writtenIn(a()), await stock.writtenIn(b())]).toEqual(before);
    return answer;
  };

  beforeAll(async () => {
    await stock.asOwnerOf(a());
  });

  describe('in the history', () => {
    it('shows what stands on the entry, and on each correction what it changed', async () => {
      const { variantId, entry } = await bought('Typed 100 for 10, then 12');
      expect(entry).toMatchObject({ quantity: 100, arrivedUnits: 100 });

      const first = await correct(entry, 10);
      const afterOne = await linesOf({ variantId });
      const second = await correct(entry, 12);
      const afterTwo = await linesOf({ variantId });

      expect([first, second].map(({ status, body }) => [status, body])).toEqual([
        [200, { units: 10 }],
        [200, { units: 12 }],
      ]);
      const minus90 = { reason: 'entry_corrected', kind: 'units', direction: 'out', quantity: 90, correctedUnits: -90 };
      const plus2 = { reason: 'entry_corrected', kind: 'units', direction: 'in', quantity: 2, correctedUnits: 2 };
      expect(afterOne).toMatchObject([minus90, { id: entry.id, quantity: 100, arrivedUnits: 10 }]);
      expect(afterTwo).toMatchObject([plus2, minus90, { id: entry.id, quantity: 100, arrivedUnits: 12 }]);
      expect(afterTwo.map((line) => ['arrivedUnits' in line, 'correctedUnits' in line])).toEqual([
        [false, true],
        [false, true],
        [true, false],
      ]);
    });

    it('shows what stands also on a page that leaves the corrections out', async () => {
      const { variantId, entry } = await bought('Seen alone');
      await correct(entry, 10);

      expect(theOnly(await linesOf({ variantId, reasons: 'received' })).arrivedUnits).toBe(10);
    });

    it.each([
      ['a count since', (itemId: string) => stock.adjust(itemId, { delta: -90, reason: 'stock_count' })],
      ['counting that was stopped', (itemId: string) => stock.stop(itemId)],
    ])('says the stock was left as it was after %s', async (since, happen) => {
      const { variantId, itemId, entry } = await bought(`Left alone by ${since}`);
      expect((await happen(itemId)).status).toBeLessThan(300);

      expect((await correct(entry, 10)).status).toBe(200);

      expect((await linesOf({ variantId }))[0]).toMatchObject({
        ...{ reason: 'entry_corrected', kind: 'shelf-unchanged', quantity: null, correctedUnits: -90 },
      });
      expect(theOnly(await linesOf({ variantId, reasons: 'received' })).arrivedUnits).toBe(10);
    });

    it('says neither of a new price nor of packaging', async () => {
      const { variantId, itemId } = await bought('With a new price');
      await stock.edit(itemId, { price: 500 });
      const packagingId = await stock.packaged({ name: 'Box of the history' });

      const price = theOnly(await linesOf({ variantId, reasons: 'price_change' }));
      const packaging = (await linesOf({ reasons: 'received' })).find((line) => line.packagingId === packagingId);

      expect(packaging).toMatchObject({ quantity: 10 });
      for (const line of [price, packaging]) {
        expect(line).not.toHaveProperty('arrivedUnits');
        expect(line).not.toHaveProperty('correctedUnits');
      }
    });
  });

  it('takes a member who may only adjust stock', async () => {
    const { entry } = await bought('Just the key');
    await kit.api().asMember(a(), [ADJUST]);

    const answer = await correct(entry, 10);
    await stock.asOwnerOf(a());

    expect([answer.status, answer.body]).toEqual([200, { units: 10 }]);
  });

  it.each<PermissionKey>(['inventory.stock.add', 'finance.wallets.correct'])(
    'refuses a member who only has "%s"',
    async (key) => {
      const { entry } = await bought(`Without the key: ${key}`);
      await kit.api().asMember(a(), [key]);

      const answer = await withoutAWrite(() => correct(entry, 10));
      await stock.asOwnerOf(a());

      expect(answer.status).toBe(403);
    },
  );

  it('refuses a body that is not a time and whole units, and a request without a key', async () => {
    const { entry } = await bought('Refused bodies');
    const { id, recordedAt } = entry;
    const bodies = [
      ...[-1, 1.5, 1_000_001].map((units) => ({ recordedAt, units })),
      { units: 10 },
      { recordedAt: 'yesterday', units: 10 },
      { recordedAt, units: 10, price: 1 },
    ];

    for (const body of bodies) {
      const answer = await withoutAWrite(() => stock.correctEntry(id, body));
      expect(saying(answer), JSON.stringify(body)).toEqual([422, 'inventory.invalid-input']);
    }
    const unkeyed = await withoutAWrite(() =>
      kit.api().rest('POST', pathOf(R.correctEntry, id), { recordedAt, units: 10 }),
    );
    expect(saying(unkeyed)).toEqual([400, 'inventory.idempotency-key-required']);
  });

  it('answers a repeated request the same, and refuses its key for another number', async () => {
    const { variantId, entry } = await bought('Sent twice');
    const key = randomUUID();

    const answers = [await correct(entry, 10, key), await correct(entry, 10, key), await correct(entry, 11, key)];

    expect(answers.map(saying)).toEqual([
      [200, undefined],
      [200, undefined],
      [422, 'inventory.idempotency-key-reused'],
    ]);
    expect(await linesOf({ variantId })).toHaveLength(2);
  });

  it('refuses units that are gone from the shelf', async () => {
    const { itemId, entry } = await bought('Written off since');
    await stock.adjust(itemId, { delta: -90, reason: 'theft_or_loss' });

    expect(saying(await withoutAWrite(() => correct(entry, 10)))).toEqual([409, 'inventory.not-enough-on-shelf']);
  });

  it('gives one answer for every entry it cannot correct, and writes nothing', async () => {
    const { variantId, itemId, entry } = await bought('Guarded');
    await stock.adjust(itemId, { delta: -1, reason: 'theft_or_loss' });
    const loss = theOnly(await linesOf({ variantId, reasons: 'theft_or_loss' }));
    const packagingId = await stock.packaged({ name: 'Box to correct' });
    const packaging = (await linesOf({ reasons: 'received' })).find((line) => line.packagingId === packagingId);
    if (packaging === undefined) throw new Error('the packaging has no entry');
    const older = await bought('From before the counts were kept');
    await kit.api().sql('UPDATE inventory_movement SET "shelfCounts" = NULL WHERE id = $1', [older.entry.id]);
    await stock.asOwnerOf(b());
    const ofB = await bought('Of business B');
    await stock.asOwnerOf(a());
    const unknown = await withoutAWrite(() => correct({ ...entry, id: '9007199254740881' }, 10));

    const refused = [
      await withoutAWrite(() => correct({ ...entry, id: 'abc' }, 10)),
      await withoutAWrite(() => correct({ ...entry, recordedAt: '2026-12-31T23:00:00.000Z' }, 10)),
      await withoutAWrite(() => correct(loss, 10)),
      await withoutAWrite(() => correct(packaging, 5)),
      await withoutAWrite(() => correct(older.entry, 10)),
      await withoutAWrite(() => correct(ofB.entry, 10)),
    ];
    await kit.api().asMember(a(), [ADJUST], [a().stores[1]]);
    refused.push(await withoutAWrite(() => correct(entry, 10)));
    await stock.asOwnerOf(a());

    expect(saying(unknown)).toEqual([404, 'inventory.entry-not-found']);
    expect(refused.map(({ status, body }) => [status, body])).toEqual(refused.map(() => [404, unknown.body]));
  });
});
