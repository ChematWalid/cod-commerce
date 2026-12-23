import { SHOWN_CODES, codeMessageIdOf } from '../model/errors';

/** Ids the scan cannot see (D89): the codes' own sentences. */
export const DYNAMIC_MESSAGE_IDS: readonly string[] = SHOWN_CODES.map(codeMessageIdOf);
