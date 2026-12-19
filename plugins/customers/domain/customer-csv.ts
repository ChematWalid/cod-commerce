import { guardCell } from '@cod/shared';
import { type CustomerRecord, phoneFor } from './customer-record';

/** The export's columns (D4708), stable machine names; the file is data, the dashboard labels nothing in it. */
export const CUSTOMERS_CSV_COLUMNS = [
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

const instantCell = (at: Date | null): string => at?.toISOString() ?? '';

function recordOf(customer: CustomerRecord, seesPhone: boolean): string[] {
  return [
    customer.name ?? '',
    phoneFor(customer.phoneE164, seesPhone),
    customer.wilayaCode ?? '',
    customer.communeOns === null ? '' : String(customer.communeOns),
    String(customer.ordersCount),
    String(customer.inProgressCount),
    String(customer.deliveredCount),
    String(customer.returnedCount),
    String(customer.canceledCount),
    String(customer.spent),
    instantCell(customer.firstOrderAt),
    instantCell(customer.lastOrderAt),
    customer.isBanned ? 'yes' : 'no',
  ];
}

/**
 * The export's records: the header, then one per customer with the phone masked as the list masks it (D4703). Every
 * cell goes through the formula guard (D2209), since a buyer name is buyer-typed text.
 */
export function customersCsvRecordsOf(customers: readonly CustomerRecord[], seesPhone: boolean): string[][] {
  const records = [[...CUSTOMERS_CSV_COLUMNS], ...customers.map((customer) => recordOf(customer, seesPhone))];
  return records.map((record) => record.map(guardCell));
}
