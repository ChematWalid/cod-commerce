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
];
