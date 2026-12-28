import { type DomainError, MAX_ORDER_PACKED_PRODUCTS, MAX_ORDER_UNITS } from '@cod/shared';
import { type ConfigService, I18nError, I18nService } from '@vendure/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { withOrderOpsErrors } from '../../api/error-mapping';
import { OrderOpsTranslations } from '../../api/order-ops-translations';
import { EditedCartRefusedError } from '../../domain/edit/errors';
import { OrderConfirmBlockedError } from '../../domain/errors';

type Handled = Parameters<ReturnType<I18nService['handle']>>;

const i18n = new I18nService({} as ConfigService);

async function messageIn(language: string, refusal: DomainError): Promise<string> {
  const error = await withOrderOpsErrors(() => Promise.reject(refusal)).catch((thrown: unknown) => thrown);
  if (!(error instanceof I18nError)) throw error;
  const req = { headers: { 'accept-language': language }, query: {}, url: '/' } as unknown as Handled[0];
  const res = { locals: {}, setHeader: () => undefined, on: () => undefined } as unknown as Handled[1];
  await new Promise<void>((resolve) => {
    void i18n.handle()(req, res, () => {
      resolve();
    });
  });
  return (req as Handled[0] & { t: (key: string, variables: object) => string }).t(error.message, error.variables);
}

describe('the API messages of order-ops, as Vendure formats them', () => {
  beforeAll(async () => {
    await i18n.onModuleInit();
    new OrderOpsTranslations(i18n).onApplicationBootstrap();
  });

  it.each([
    ['en', /^An order can hold at most (\d+) units, /],
    ['ar', /^لا يمكن أن يتجاوز الطلب الواحد (\d+) قطعة/],
  ])('name the unit limit in %s', async (language, text) => {
    const message = await messageIn(
      language,
      new EditedCartRefusedError([{ variantId: '7', reason: 'too-many-units' }]),
    );

    expect(text.exec(message)?.[1]).toBe(String(MAX_ORDER_UNITS));
  });

  it.each([
    ['en', /^The packs in this order hold too many different products \(at most (\d+)\)\. /],
    ['ar', /^تحتوي حزم هذا الطلب على عدد كبير جدًا من المنتجات المختلفة \((\d+) كحد أقصى\)\. /],
  ])('name the limit of products in packs in %s', async (language, text) => {
    const message = await messageIn(
      language,
      new EditedCartRefusedError([{ variantId: '7', reason: 'too-many-products' }]),
    );

    expect(text.exec(message)?.[1]).toBe(String(MAX_ORDER_PACKED_PRODUCTS));
  });

  it.each([
    ['en', 'This order cannot be confirmed: stock is short'],
    ['ar', 'لا يمكن تأكيد هذا الطلب: stock is short'],
  ])('say why a confirm is blocked in %s', async (language, text) => {
    expect(await messageIn(language, new OrderConfirmBlockedError('stock is short'))).toBe(text);
  });
});
