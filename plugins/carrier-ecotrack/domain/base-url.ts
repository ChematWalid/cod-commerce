import { isPublicHttpsUrl } from '@cod/shared';

/** The config field a merchant types their carrier's address in. */
export const BASE_URL_FIELD = 'baseUrl';

/** `https://` and a host, without a port or a login; what follows the host is allowed and never used. */
export const BASE_URL_PATTERN = String.raw`https:\/\/[^\s\/:@?#\\]+(?:[\/?#].*)?`;

const BASE_URL = new RegExp(`^(?:${BASE_URL_PATTERN})$`, 'u');

/** The https origin of a typed address, else null: the merchant's token is sent there. */
export function originOfUrl(value: string): string | null {
  if (!BASE_URL.test(value) || !isPublicHttpsUrl(value)) return null;
  const { origin, port } = new URL(value);
  return port === '' ? origin : null;
}
