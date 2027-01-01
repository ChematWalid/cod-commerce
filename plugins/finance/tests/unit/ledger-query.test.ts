import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { cursorOf } from '../../api/page-cursor';
import { ledgerQueryOf } from '../../api/wallets/ledger-query';

const encoded = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('the cursor of the ledger', () => {
  it.each([false, true])('leads back to the position it was made from, ahead of its date: %s', (isAhead) => {
    const position = { occurredAt: new Date('2026-12-28T10:20:30.456Z'), id: '9007199254740993', isAhead };

    expect(ledgerQueryOf({ cursor: cursorOf(position) }).window.after).toEqual(position);
  });

  it.each([
    ['no JSON', 'zzz'],
    ['nothing', ''],
    ['another shape', encoded({ id: '1' })],
    ['a day that does not exist', encoded(['2026-02-30T00:00:00.000Z', '1', false])],
    ['SQL for a time', encoded(["now()'; --", '1', false])],
    ['an id past what the database holds', encoded(['2026-12-28T10:20:30.456Z', '9999999999999999999', false])],
    ['an id that is a number', encoded(['2026-12-28T10:20:30.456Z', 1, false])],
    ['a business beside the position', encoded(['2026-12-28T10:20:30.456Z', '1', false, '7002'])],
  ])('is refused when it holds %s', (_case, cursor) => {
    expect(() => ledgerQueryOf({ cursor })).toThrow(expect.objectContaining({ code: C.INVALID_INPUT }) as Error);
  });
});

describe('the days of the ledger', () => {
  it("run from midnight to midnight in the business's time zone, the last day included", () => {
    const { filter } = ledgerQueryOf({ from: '2026-12-01', to: '2026-12-02' });

    expect(filter).toMatchObject({
      from: new Date('2026-11-30T23:00:00Z'),
      before: new Date('2026-12-02T23:00:00Z'),
    });
  });
});
