import { toBusinessId } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { RETURNED_STOCK_REGISTRAR } from '../../domain/ports/returned-stock.port';
import { RegisteredReturnedStock } from '../../infrastructure/returned-stock.registry';
import { ReturnsPlugin } from '../../returns.plugin';

const TX = { businessId: toBusinessId('9') };
const GOODS = { returnId: '1', codOrderId: '5', storeId: '2', at: new Date(0) };
const ARRIVED = { ...GOODS, parcelId: null, locationId: null, lines: [] };
const AWAITED = { returnId: '1', storeId: '2', lines: [{ variantId: '7', missingQty: 1 }] };
const UNDONE = [{ ...GOODS, endId: '700' }];

function registryWith(work?: () => Promise<void>) {
  const stockFailed = vi.fn();
  const registry = new RegisteredReturnedStock({ stockFailed });
  if (work !== undefined) {
    const answers = { refusalOf: () => Promise.resolve(null), foundOf: () => Promise.resolve(new Map()) };
    registry.register({ processed: work, reversed: work, ...answers });
  }
  return { registry, stockFailed };
}

describe('what moves the stock of returns', () => {
  it('fails a return when nothing is registered, and never skips its stock', async () => {
    const { registry } = registryWith();

    await expect(registry.processed(TX, ARRIVED)).rejects.toThrow('Nothing is registered');
    await expect(registry.reversed(TX, UNDONE)).rejects.toThrow('Nothing is registered');
  });

  it('is asked in the transaction of the return, and registered once', async () => {
    const { registry, stockFailed } = registryWith();
    const stock = {
      processed: vi.fn(() => Promise.resolve()),
      reversed: vi.fn(() => Promise.resolve()),
      refusalOf: () => Promise.resolve(null),
      foundOf: () => Promise.resolve(new Map()),
    };
    registry.register(stock);

    await registry.processed(TX, ARRIVED);
    await registry.reversed(TX, UNDONE);

    expect(stock.processed).toHaveBeenCalledExactlyOnceWith(TX, ARRIVED);
    expect(stock.reversed).toHaveBeenCalledExactlyOnceWith(TX, UNDONE);
    expect(stockFailed).not.toHaveBeenCalled();
    expect(() => {
      registry.register(stock);
    }).toThrow('already registered');
  });

  it('tells every failure of the stock, and hands it back so the return is rolled back', async () => {
    const fault = new Error('the fault');
    const { registry, stockFailed } = registryWith(() => Promise.reject(fault));

    await expect(registry.processed(TX, ARRIVED)).rejects.toBe(fault);
    await expect(registry.reversed(TX, UNDONE)).rejects.toBe(fault);

    expect(stockFailed.mock.calls).toEqual([
      [TX, 'processed', [ARRIVED], fault],
      [TX, 'reversed', UNDONE, fault],
    ]);
  });

  it('hands a lock conflict back without telling it as a failure', async () => {
    const conflict = Object.assign(new Error('deadlock detected'), { code: '40P01' });
    const { registry, stockFailed } = registryWith(() => Promise.reject(conflict));

    await expect(registry.reversed(TX, UNDONE)).rejects.toBe(conflict);

    expect(stockFailed).not.toHaveBeenCalled();
  });

  it('says which missing units turned up, and never guesses when nothing is registered', async () => {
    const { registry } = registryWith();
    const foundOf = vi.fn(() => Promise.resolve(new Map([['7', 1]])));

    expect(() => registry.foundOf(TX, AWAITED)).toThrow('Nothing is registered');
    registry.register({
      processed: () => Promise.resolve(),
      reversed: () => Promise.resolve(),
      refusalOf: () => Promise.resolve(null),
      foundOf,
    });

    expect(await registry.foundOf(TX, AWAITED)).toEqual(new Map([['7', 1]]));
    expect(foundOf).toHaveBeenCalledExactlyOnceWith(TX, AWAITED);
  });

  it('is open to the plugin that keeps the stock', () => {
    expect(Reflect.getMetadata('exports', ReturnsPlugin)).toContain(RETURNED_STOCK_REGISTRAR);
  });
});
