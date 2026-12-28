import { toBusinessId } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { RETURNED_STOCK_REGISTRAR } from '../../domain/ports/returned-stock.port';
import { RegisteredReturnedStock } from '../../infrastructure/returned-stock.registry';
import { ReturnsPlugin } from '../../returns.plugin';

const TX = { businessId: toBusinessId('9') };
const GOODS = { returnId: '1', codOrderId: '5', storeId: '2', at: new Date(0) };
const ARRIVED = { ...GOODS, parcelId: null, lines: [] };
const UNDONE = [{ ...GOODS, endId: '700' }];

describe('what moves the stock of returns', () => {
  it('fails a return when nothing is registered, and never skips its stock', async () => {
    const registry = new RegisteredReturnedStock();

    await expect(registry.processed(TX, ARRIVED)).rejects.toThrow('Nothing is registered');
    await expect(registry.reversed(TX, UNDONE)).rejects.toThrow('Nothing is registered');
  });

  it('is asked in the transaction of the return, and registered once', async () => {
    const registry = new RegisteredReturnedStock();
    const stock = { processed: vi.fn(() => Promise.resolve()), reversed: vi.fn(() => Promise.resolve()) };
    registry.register(stock);

    await registry.processed(TX, ARRIVED);
    await registry.reversed(TX, UNDONE);

    expect(stock.processed).toHaveBeenCalledExactlyOnceWith(TX, ARRIVED);
    expect(stock.reversed).toHaveBeenCalledExactlyOnceWith(TX, UNDONE);
    expect(() => {
      registry.register(stock);
    }).toThrow('already registered');
  });

  it('is open to the plugin that keeps the stock', () => {
    expect(Reflect.getMetadata('exports', ReturnsPlugin)).toContain(RETURNED_STOCK_REGISTRAR);
  });
});
