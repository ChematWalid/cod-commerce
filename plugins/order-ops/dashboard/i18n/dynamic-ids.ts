import { SHOWN_ERROR_CODES } from '../model/api-error';

/** Ids the scan cannot see (D89): the server's order-ops error codes, shown as messages of the same id. */
export const DYNAMIC_MESSAGE_IDS: readonly string[] = [...SHOWN_ERROR_CODES];
