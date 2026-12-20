import { BUYER_PHONE_FORMAT } from '../phone/phone';

const SHOWN_HEAD = 4;
const SHOWN_TAIL = 2;

/**
 * The mark every masked value carries. A spam rule value holding it was masked on the way out, so a rule saved back
 * with it is refused, never stored (D4614).
 */
export const MASK_MARK = '•';
const HIDDEN = `${MASK_MARK}${MASK_MARK} ${MASK_MARK}${MASK_MARK}`;

/**
 * A buyer phone as a reviewer without `orders.spam.view-phone` sees it (D4510): `+213555123411` → `0555 •• •• 11`.
 * A number of another country keeps only its last two digits. The api masks; frontends never get the full number.
 */
export function maskPhone(phoneE164: string): string {
  const tail = phoneE164.slice(-SHOWN_TAIL);
  const countryPrefix = `+${BUYER_PHONE_FORMAT.countryCode}`;
  if (!phoneE164.startsWith(countryPrefix)) return `${HIDDEN} ${tail}`;
  const national = BUYER_PHONE_FORMAT.trunkPrefix + phoneE164.slice(countryPrefix.length);
  return `${national.slice(0, SHOWN_HEAD)} ${HIDDEN} ${tail}`;
}
