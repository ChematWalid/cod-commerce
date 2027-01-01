import { toBusinessId } from '@cod/shared';
import { In } from 'typeorm';
import { describe, expect, it } from 'vitest';
import type { HistoryEntry } from '../../domain/ports/stock-reads.port';
import { StockHistoryQuery } from '../../infrastructure/stock-history.query';

describe('the other side of the transfers on a page', () => {
  it('is looked for only at the moments of those transfers', async () => {
    const asked: unknown[] = [];
    const find = (_scope: unknown, { where }: { readonly where: object }) => {
      asked.push(where);
      return Promise.resolve([]);
    };
    const moment = new Date('2026-12-28T10:00:00Z');
    const entry = { storeId: '5', variantId: '41', transferId: '900', recordedAt: moment } as HistoryEntry;

    await new StockHistoryQuery({ for: () => ({ find }) } as never).sidesOf({ businessId: toBusinessId('7') }, [entry]);

    expect(asked).toEqual([expect.objectContaining({ recordedAt: In([moment]), transferId: In(['900']) })]);
  });
});
