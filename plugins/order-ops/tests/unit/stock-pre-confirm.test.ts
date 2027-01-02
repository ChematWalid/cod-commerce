import type { CodOrderDispatchReader, OrderLineStock, OrderStockReader } from '@cod/plugin-order-intake';
import type { TenantTransaction } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import type { ActionOrder } from '../../domain/ports/order-actions.port';
import type { PreConfirmChecks } from '../../infrastructure/pre-confirm-checks';
import { StockPreConfirmCheck } from '../../infrastructure/stock-pre-confirm.check';

const scope = { businessId: toBusinessId('4100000000000000001') };
const order = { id: '51', storeId: '42' } as ActionOrder;
const lineOf = (change: Partial<OrderLineStock> = {}): OrderLineStock => ({
  codOrderId: '51',
  variantId: '7',
  available: 1,
  isShort: true,
  canLeave: false,
  sellsWhenOut: false,
  ...change,
});

const namedOn = (variantId: string) => ({ variantId, label: `Shawl ${variantId}` });

function checkOver(lines: readonly OrderLineStock[], { mayWarn = true } = {}) {
  const register = vi.fn();
  const of = vi.fn(() => Promise.resolve(lines));
  const check = new StockPreConfirmCheck(
    { register } as unknown as PreConfirmChecks,
    {
      run: (ctx: RequestContext, _scope: unknown, work: (tx: RequestContext) => Promise<unknown>) => work(ctx),
    } as unknown as TenantTransaction,
    { of } as unknown as OrderStockReader,
    {
      findForDispatch: () =>
        Promise.resolve([
          {
            items: [
              { ...namedOn('7'), components: [] },
              { ...namedOn('9'), components: [namedOn('8')] },
            ],
          },
        ]),
    } as unknown as CodOrderDispatchReader,
  );
  const ctx = { userHasPermissions: () => mayWarn } as unknown as RequestContext;
  return { check, of, register, answer: () => check.check(ctx, scope, order) };
}

describe('the stock check before a confirm', () => {
  it('registers itself as a check that never stops a confirm', () => {
    const { check, register } = checkOver([]);

    check.onModuleInit();

    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'stock', warningIfItFails: 'stock.not-checked' }),
    );
  });

  it('names the products that are short and gives no number of units', async () => {
    const { answer } = checkOver([lineOf(), lineOf({ variantId: '8', isShort: false, canLeave: true })]);

    expect(await answer()).toEqual({ kind: 'warn', message: 'stock.short', lines: ['Shawl 7'] });
  });

  it('names a product that is packed in a line', async () => {
    const { answer } = checkOver([lineOf({ variantId: '8' })]);

    expect(await answer()).toMatchObject({ lines: ['Shawl 8'] });
  });

  it('says so when every short product sells when out, and not when only one does', async () => {
    const sellsOn = lineOf({ sellsWhenOut: true, canLeave: true });

    const all = await checkOver([sellsOn]).answer();
    const some = await checkOver([sellsOn, lineOf({ variantId: '8' })]).answer();

    expect([all, some]).toMatchObject([{ message: 'stock.short-but-sells-on' }, { message: 'stock.short' }]);
  });

  it('reads nothing and warns of nothing for a member without the stock warnings key', async () => {
    const { answer, of } = checkOver([lineOf()], { mayWarn: false });

    expect(await answer()).toEqual({ kind: 'ok' });
    expect(of).not.toHaveBeenCalled();
  });
});
