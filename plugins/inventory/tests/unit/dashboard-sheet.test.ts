import {
  confirmStockSheetBodySchema,
  IMPORT_MAX_BYTES,
  type StockSheetChange,
  type StockSheetPreview,
  type StockSheetProblem,
  type StockSheetResult,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { leftOutWordsOf } from '../../dashboard/model/left-out';
import { fileProblemOf, formatOf } from '../../dashboard/model/sheet-file';
import {
  confirmBodyOf,
  endWordsOf,
  runOf,
  runSheet,
  savedCountOf,
  type SheetRun,
  stepOf,
} from '../../dashboard/model/sheet-run';

const figures = { quantity: 1, lowQuantity: null };
const change = (row: number): StockSheetChange => ({
  ...{ row, variantId: String(row), sku: '', name: `Size ${String(row)}`, now: figures, next: figures },
  version: `v${String(row)}`,
});
const problem = (row: number, why: StockSheetProblem['problem'] = 'stock-moved'): StockSheetProblem => ({
  ...{ row, variantId: String(row), sku: '', name: '', problem: why },
});
const previewOf = (rows: readonly number[], problems: readonly StockSheetProblem[] = []): StockSheetPreview => ({
  ...{ importId: '5', etag: '"e"', unchangedCount: 0, keptLowQuantityCount: 0 },
  changes: rows.map(change),
  problems,
});
const answer = (part: Partial<StockSheetResult>): StockSheetResult => ({
  ...{ appliedCount: 0, leftCount: 0, nextAfter: null, unchangedCount: 0, problems: [] },
  ...part,
});

describe('confirming a stock sheet', () => {
  it('sends every part from where the one before stopped, with the versions of the whole sheet', async () => {
    const preview = previewOf([2, 3, 4]);
    const answers = [answer({ nextAfter: 2, leftCount: 2 }), answer({ nextAfter: 3, leftCount: 1 }), answer({})];
    const sent: unknown[] = [];
    const leftCounts: number[] = [];

    const done = await runSheet(
      runOf(preview),
      (run) => {
        sent.push(confirmStockSheetBodySchema.parse(confirmBodyOf(preview, run)));
        return Promise.resolve(answers[sent.length - 1] ?? answer({}));
      },
      ({ leftCount }) => leftCounts.push(leftCount),
    );

    const seen = { '2': 'v2', '3': 'v3', '4': 'v4' };
    expect(sent).toEqual([0, 2, 3].map((after) => ({ etag: '"e"', seen, after })));
    expect(leftCounts).toEqual([2, 1, 0]);
    expect([done.isDone, savedCountOf(preview, done)]).toEqual([true, 3]);
  });

  it('goes on from the last answer after the connection was lost', async () => {
    const preview = previewOf([2, 3]);
    let kept: SheetRun = runOf(preview);
    const keep = (run: SheetRun): void => {
      kept = run;
    };
    const losing = (run: SheetRun): Promise<StockSheetResult> =>
      run.after === 0
        ? Promise.resolve(answer({ nextAfter: 2, leftCount: 1 }))
        : Promise.reject(new TypeError('Failed to fetch'));

    await expect(runSheet(kept, losing, keep)).rejects.toThrow('Failed to fetch');
    const savedSoFar = savedCountOf(preview, kept);
    const asked: number[] = [];
    const done = await runSheet(
      kept,
      ({ after }) => {
        asked.push(after);
        return Promise.resolve(answer({ unchangedCount: 1 }));
      },
      keep,
    );

    expect(savedSoFar).toBe(1);
    expect(asked).toEqual([2]);
    expect(savedCountOf(preview, done)).toBe(2);
  });

  it('collects the rows left out of all parts, each once and with the reason of the preview', async () => {
    const preview = previewOf([2, 4], [problem(3, 'order-being-sent')]);
    const answers = [
      answer({ nextAfter: 3, leftCount: 1, problems: [problem(3)] }),
      answer({ problems: [problem(4)] }),
    ];

    const done = await runSheet(
      runOf(preview),
      () => Promise.resolve(answers.shift() ?? answer({})),
      () => undefined,
    );

    expect(done.leftOut.map(({ row, problem: why }) => [row, why])).toEqual([
      [3, 'order-being-sent'],
      [4, 'stock-moved'],
    ]);
    expect(savedCountOf(preview, done)).toBe(1);
  });
});

describe('what a run of a stock sheet says', () => {
  const preview = previewOf([2, 4, 6], [problem(3)]);
  const start = runOf(preview);

  it('is still to review only before it starts', () => {
    expect(stepOf(start, false, null)).toBe('review');
    expect(stepOf(start, true, null)).toBe('saving');
    expect(stepOf(start, false, new Error('lost'))).toBe('stopped');
    expect(stepOf({ ...start, isDone: true }, false, null)).toBe('done');
  });

  it('counts what was saved and left out, whether it ended or stopped', () => {
    const leftOut = { id: 'inventory.sheet-left-out', values: { count: 1 } };

    expect(endWordsOf(preview, { ...start, after: 2 })).toEqual([
      { id: 'inventory.sheet-saved-so-far', values: { count: 1 } },
      leftOut,
    ]);
    expect(endWordsOf(preview, { ...start, isDone: true })).toEqual([
      { id: 'inventory.sheet-saved', values: { count: 3 } },
      leftOut,
    ]);
    expect(endWordsOf(previewOf([2]), { ...runOf(previewOf([2])), isDone: true })).toHaveLength(1);
  });
});

describe('the file of a stock sheet', () => {
  it('is an Excel or CSV file with something in it, and not too large', () => {
    const file = (name: string, size = 10) => ({ name, size });

    expect([formatOf(file('Stock.XLSX')), formatOf(file('a.csv')), formatOf(file('csv'))]).toEqual([
      'xlsx',
      'csv',
      null,
    ]);
    expect(fileProblemOf(file('a.csv'))).toBeNull();
    expect(fileProblemOf(file('a.pdf'))).toBe('inventory.file-type');
    expect(fileProblemOf(file('a.csv', 0))).toBe('inventory.file-empty');
    expect(fileProblemOf(file('a.csv', IMPORT_MAX_BYTES + 1))).toBe('inventory.code-sheet-too-large');
  });
});

describe('why a row is left out', () => {
  it('names the order whose parcel is in doubt, but only to a member who may see it', () => {
    const doubted = problem(2, 'order-in-doubt');

    expect(leftOutWordsOf({ ...doubted, orderNumber: null }, 'en')).toEqual({ id: 'inventory.code-order-in-doubt' });
    expect(leftOutWordsOf({ ...doubted, orderNumber: '#0010' }, 'en').id).toBe('inventory.code-order-in-doubt-named');
  });

  it('sends a count beside an unconfirmed parcel to the stock page, with the order a member may see', () => {
    const unconfirmed = problem(2, 'order-unconfirmed');

    expect(leftOutWordsOf(unconfirmed, 'en').id).toBe('inventory.row-order-unconfirmed');
    expect(leftOutWordsOf({ ...unconfirmed, orderNumber: '1001' }, 'en').id).toBe(
      'inventory.row-order-unconfirmed-named',
    );
  });

  it('names the order that waits for its turn, but only to a member who may see it', () => {
    const waiting = problem(2, 'order-waiting');

    expect(leftOutWordsOf({ ...waiting, orderNumber: null }, 'en').id).toBe('inventory.code-order-waiting');
    expect(leftOutWordsOf({ ...waiting, orderNumber: '1001' }, 'en').id).toBe('inventory.code-order-waiting-named');
  });

  it('names the order only when the server does', () => {
    const held = problem(2, 'order-being-sent');

    expect(leftOutWordsOf(held, 'en').id).toBe('inventory.code-order-being-sent');
    expect(leftOutWordsOf({ ...held, orderNumber: null }, 'en').id).toBe('inventory.code-order-being-sent');
    expect(leftOutWordsOf({ ...held, orderNumber: '1001' }, 'en')).toMatchObject({
      id: 'inventory.code-order-being-sent-named',
      values: { number: expect.stringContaining('1001') as string },
    });
  });

  it('names the cell that is no number and the products of a pack', () => {
    const cell = leftOutWordsOf({ ...problem(2, 'not-a-whole-number'), column: 'price' }, 'en');
    const products = [
      { productId: '1', name: 'Soap' },
      { productId: '2', name: 'Towel' },
    ];
    const pack = leftOutWordsOf({ ...problem(2, 'pack'), products }, 'ar');

    expect(cell.values).toEqual({ column: expect.stringContaining('price') as string });
    expect(pack.values?.['products']).toMatch(/Soap.*، .*Towel/);
  });
});
