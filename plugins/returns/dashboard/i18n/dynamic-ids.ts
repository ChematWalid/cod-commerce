import { codeMessageIdOf, SHOWN_CODES } from '../model/errors';

/** Ids the scan cannot see (D89): the codes' own sentences, the two sorts and the table's columns. */
export const DYNAMIC_MESSAGE_IDS: readonly string[] = [
  ...SHOWN_CODES.map(codeMessageIdOf),
  'returns.sort-newest',
  'returns.sort-oldest',
  'returns.col-order',
  'returns.col-customer',
  'returns.col-items',
  'returns.col-shipment',
  'returns.col-date',
  'returns.scan-added',
  'returns.scan-added-many',
  'returns.scan-duplicate',
  'returns.scan-full',
  'returns.scan-not-found',
  'returns.scan-bulk-result',
  'returns.scan-bulk-restock',
  'returns.scan-bulk-damaged',
  'returns.scan-confirm-restock',
  'returns.scan-confirm-damaged',
];
