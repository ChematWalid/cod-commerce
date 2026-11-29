import { isIP, isIPv4 } from 'node:net';

const IPV6_GROUPS = 8;
/** An IPv6 network is 64 bits: the first four of eight 16-bit groups. A household or host gets the whole /64. */
const IPV6_NETWORK_GROUPS = 4;
const IPV4_MAPPED_GROUP = 5;
const HEX_RADIX = 16;
const BYTE = 256;

/** The eight 16-bit groups of an IPv6 address, `::` and a dotted IPv4 tail expanded. */
function ipv6Groups(address: string): number[] {
  const withoutZone = address.split('%')[0] ?? address;
  const lastColon = withoutZone.lastIndexOf(':');
  const tail = withoutZone.slice(lastColon + 1);
  const text = isIPv4(tail)
    ? `${withoutZone.slice(0, lastColon + 1)}${tail
        .split('.')
        .map(Number)
        .reduce<number[]>((pairs, octet, index) => {
          pairs[Math.floor(index / 2)] = (pairs[Math.floor(index / 2)] ?? 0) * BYTE + octet;
          return pairs;
        }, [])
        .map((pair) => pair.toString(HEX_RADIX))
        .join(':')}`
    : withoutZone;
  const [head = '', rest] = text.split('::');
  const front = head === '' ? [] : head.split(':');
  const back = rest === undefined || rest === '' ? [] : rest.split(':');
  const fill = rest === undefined ? [] : Array<string>(IPV6_GROUPS - front.length - back.length).fill('0');
  return [...front, ...fill, ...back].map((group) => parseInt(group, HEX_RADIX));
}

/**
 * The key of one client: IPv4 as written, IPv4-mapped IPv6 as the IPv4 it wraps, and any other IPv6 address as
 * its /64 network (`2001:db8:0:0::/64`), because one subscriber can freely pick addresses within its /64.
 */
function canonical(address: string): string {
  const lower = address.toLowerCase();
  if (isIPv4(lower)) {
    return lower;
  }
  const groups = ipv6Groups(lower);
  const mapped =
    groups.slice(0, IPV4_MAPPED_GROUP).every((group) => group === 0) && groups[IPV4_MAPPED_GROUP] === 0xffff;
  if (mapped) {
    return [groups[6] ?? 0, groups[7] ?? 0].flatMap((pair) => [Math.floor(pair / BYTE), pair % BYTE]).join('.');
  }
  return `${groups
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
