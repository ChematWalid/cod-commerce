import type { Snowflake } from '@cod/shared';
import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INVENTORY_METRICS } from '../../domain/constants';
import { StockItemNotFoundError } from '../../domain/errors';
import { OptionMoveSignals } from '../../infrastructure/option-move.signals';

const ASKED = { itemId: '9', toVariantId: '43' as Snowflake, quantity: 15, damaged: 0 };
const DONE = { businessId: '7', storeId: '5', outcome: 'moved' } as const;

describe('the signals of a move to another option', () => {
  const added: [string, Attributes][] = [];
  const lines: unknown[] = [];

  beforeEach(() => {
    added.length = 0;
    lines.length = 0;
    const createCounter = (name: string) => ({ add: (_: number, on: Attributes) => added.push([name, on]) });
    vi.spyOn(metrics, 'getMeter').mockReturnValue({ createCounter } as unknown as Meter);
    vi.spyOn(Logger, 'info').mockImplementation((line) => void lines.push(JSON.parse(line)));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('count it by outcome and log both options by id', async () => {
    await new OptionMoveSignals().moved(ASKED, () => Promise.resolve(DONE));

    expect(added).toEqual([[INVENTORY_METRICS.optionMoves, { outcome: 'moved' }]]);
    expect(lines).toEqual([{ event: 'inventory.moved_to_option', ...ASKED, ...DONE }]);
  });

  it('count a refusal and pass it on', async () => {
    const refusal = new StockItemNotFoundError();

    await expect(new OptionMoveSignals().moved(ASKED, () => Promise.reject(refusal))).rejects.toBe(refusal);

    expect(added).toEqual([[INVENTORY_METRICS.optionMoves, { outcome: 'refused' }]]);
    expect(lines).toEqual([]);
  });
});
