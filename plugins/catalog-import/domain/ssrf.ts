import {
  type HostResolver,
  type PortPolicy,
  publicAddressesOf,
  type UrlVerdict,
  vetUrl,
} from '@cod/shared/outbound-guard';
import { LINK_PORTS } from './constants';
import { LinkRefusedError } from './errors';

export { type HostResolver, isPublicAddress, type PortPolicy } from '@cod/shared/outbound-guard';

/** The production port policy: 80 and 443 only (D2214). */
export const DEFAULT_LINK_PORTS: PortPolicy = { allows: (port) => (LINK_PORTS as readonly number[]).includes(port) };

/** The guard's verdict on a link before any connection (D2214). */
export const vetLinkTarget = (link: string, ports: PortPolicy = DEFAULT_LINK_PORTS): UrlVerdict => vetUrl(link, ports);

/**
 * The addresses of `hostname`, refused unless there is at least one and **every** one is public (D2214). NXDOMAIN, a
 * DNS failure and a private address answer the same {@link LinkRefusedError}, carrying neither address nor cause.
 * @throws LinkRefusedError
 */
export async function resolveVettedHost(hostname: string, resolver: HostResolver): Promise<readonly string[]> {
  const addresses = await publicAddressesOf(hostname, resolver);
  if (addresses === null) throw new LinkRefusedError();
  return addresses;
}
