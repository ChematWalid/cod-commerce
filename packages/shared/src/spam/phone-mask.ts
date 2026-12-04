import { BUYER_PHONE_FORMAT } from '../phone/phone';

const SHOWN_HEAD = 4;
const SHOWN_TAIL = 2;
const HIDDEN = '•• ••';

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
