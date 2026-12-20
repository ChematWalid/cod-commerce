import { type CustomerRecord, phoneFor } from './customer-record';

/** The export's columns (D4708), stable machine names; the file is data, the dashboard labels nothing in it. */
export const CUSTOMERS_EXPORT_COLUMNS = [
  'name',
  'phone',
  'wilaya',
  'commune',
  'orders',
  'in_progress',
  'delivered',
  'returned',
  'cancelled',
  'spent',
  'first_order_at',
  'last_order_at',
  'blocked',
] as const;

/** One cell of the export: text or a whole number (a number cell in xlsx). */
export type CustomerExportCell = string | number;

const instantCell = (at: Date | null): string => at?.toISOString() ?? '';

/**
 * One export row per customer, the phone masked as the list masks it (D4703). The file writer guards every text cell
 * against formulas (D2209), since a buyer name is buyer-typed text.
 */
export function customerExportRowOf(customer: CustomerRecord, seesPhone: boolean): CustomerExportCell[] {
  return [
    customer.name ?? '',
    phoneFor(customer.phoneE164, seesPhone),
    customer.wilayaCode ?? '',
    customer.communeOns === null ? '' : String(customer.communeOns),
    customer.ordersCount,
    customer.inProgressCount,
    customer.deliveredCount,
    customer.returnedCount,
    customer.canceledCount,
    customer.spent,
    instantCell(customer.firstOrderAt),
    instantCell(customer.lastOrderAt),
    customer.isBanned ? 'yes' : 'no',
  ];
}
