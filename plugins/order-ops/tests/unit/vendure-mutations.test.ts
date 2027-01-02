import { describe, expect, it } from 'vitest';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';
import { VendureMutationsResolver } from '../../api/vendure-mutations.resolver';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { REFUSED_VENDURE_MUTATIONS } from '../../domain/vendure-mutations';

type MessageKey = keyof typeof en.error;

const REFUSED = Object.entries(REFUSED_VENDURE_MUTATIONS);
const keyOf = (code: string) => code.replace('.', '-') as MessageKey;

describe("Vendure's own mutations of orders and stock", () => {
  it.each(REFUSED)('%s is refused with a message and a stable code', (mutation, code) => {
    const handlers = VendureMutationsResolver.prototype as unknown as Record<string, () => never>;

    expect(handlers[mutation]).toThrow(
      expect.objectContaining({ message: `error.${keyOf(code)}`, extensions: { code } }),
    );
  });

  it.each([
    [C.VENDURE_CANCEL_REFUSED, 'Cancel order', 'إلغاء الطلب'],
    [C.VENDURE_ORDER_CHANGE_REFUSED, 'orders list', 'قائمة طلبات المتجر'],
    [C.VENDURE_DRAFT_REFUSED, 'New order', 'طلب جديد'],
    [C.VENDURE_PAYMENT_REFUSED, 'Tracking', 'التتبع'],
    [C.VENDURE_FULFILMENT_REFUSED, 'Dispatch', 'إرسال'],
    [C.VENDURE_IMPORT_REFUSED, 'Import', 'استيراد'],
    [C.VENDURE_STOCK_LOCATION_REFUSED, 'one stock location', 'موقع مخزون واحد'],
    [C.VENDURE_PRODUCT_REMOVAL_REFUSED, 'Products page', 'صفحة المنتجات'],
    [C.VENDURE_STOCK_REFUSED, 'Inventory', 'المخزون'],
    [C.VENDURE_STORE_DELETE_REFUSED, 'archiveStore', 'archiveStore'],
  ])('%s names our own way, in both languages', (code, inEnglish, inArabic) => {
    expect(en.error[keyOf(code)]).toContain(inEnglish);
    expect(ar.error[keyOf(code)]).toContain(inArabic);
  });
});
