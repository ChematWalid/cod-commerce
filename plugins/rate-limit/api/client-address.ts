import { isIP, isIPv4 } from 'node:net';
import ipaddr from 'ipaddr.js';

/** An IPv6 network is 64 bits: the first four of eight 16-bit groups. A household or host gets the whole /64. */
const IPV6_NETWORK_GROUPS = 4;
const HEX_RADIX = 16;

/**
 * The key of one client: IPv4 as written, IPv4-mapped IPv6 as the IPv4 it wraps, and any other IPv6 address as
 * its /64 network (`2001:db8:0:0::/64`), because one subscriber can freely pick addresses within its /64.
 */
function canonical(address: string): string {
  if (isIPv4(address)) {
    return address;
  }
  // The zone id goes first: ipaddr.js accepts fewer zone characters than node:net, and the key ignores it.
  const text = address.split('%')[0] ?? address;
  // ipaddr.js 2.x reads the deprecated `::a.b.c.d` as `::ffff:a.b.c.d`; the `0` prefix keeps today's key for it.
  const ip = ipaddr.IPv6.parse(/^::[^:]*$/.test(text) ? `0${text}` : text);
  if (ip.isIPv4MappedAddress()) {
    return ip.toIPv4Address().toString();
  }
  return `${ip.parts
    .slice(0, IPV6_NETWORK_GROUPS)
    .map((group) => group.toString(HEX_RADIX))
    .join(':')}::/64`;
}

/**
 * The rate-limit key of a client address (D31): the {@link canonical} form of `value` once trimmed, or null when it
 * is not a valid IPv4 or IPv6 address. Every bucket keyed by a client address uses it, so a buyer cannot get a fresh
 * bucket by writing one address another way or by moving inside its /64.
 */
export function canonicalClientAddress(value: string): string | null {
  const candidate = value.trim();
  return isIP(candidate) === 0 ? null : canonical(candidate);
}
