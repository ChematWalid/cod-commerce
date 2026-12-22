import { lookup } from 'node:dns/promises';
import { isIP, type LookupFunction } from 'node:net';
import { isPublicAddress } from './ip-address';

/** Answers every address a host name resolves to (DNS in production, a stub in tests). */
export interface HostResolver {
  resolve(hostname: string): Promise<readonly string[]>;
}

/** The operating system's resolver: every address of a name, in its own order. */
export const SYSTEM_RESOLVER: HostResolver = {
  resolve: async (hostname) => (await lookup(hostname, { all: true, order: 'verbatim' })).map((entry) => entry.address),
};

/** Which ports a URL may name. */
export interface PortPolicy {
  allows(port: number): boolean;
}

/** A URL the guard lets through: the host to connect to (an address, or a name still to resolve and vet) and port. */
export interface VettedUrl {
  readonly ok: true;
  readonly url: URL;
  /** The host as the URL spells it, without the brackets of an IPv6 literal. */
  readonly hostname: string;
  readonly port: number;
  /** An address the URL names: already classified, never resolved. */
  readonly isIpLiteral: boolean;
}

/** The guard's verdict on one URL; a refusal says nothing about why. */
export type UrlVerdict = VettedUrl | { readonly ok: false };

const REFUSED: UrlVerdict = { ok: false };
const DEFAULT_PORT_OF: Readonly<Record<string, number>> = { 'http:': 80, 'https:': 443 };
/** Names of private networks, never of a public host: one label, `localhost` and these suffixes. */
const INTERNAL_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain', '.lan', '.intranet', '.home.arpa'];

/** Whether a host name (no address) can only name a machine of a private network. */
function isInternalName(hostname: string): boolean {
  const name = hostname.toLowerCase().replace(/\.$/, '');
  if (name === '' || name === 'localhost' || !name.includes('.')) return true;
  return INTERNAL_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

/** The host of a vetted URL: an address the URL names (classified now) or a name to resolve, or none. */
function vetHost(url: URL): { hostname: string; isIpLiteral: boolean } | undefined {
  // WHATWG parsing already turned `2130706433`, `0x7f000001`, `0177.0.0.1`, `127.1` and `0` into dotted addresses,
  // lower-cased names and refused zone ids.
  const hostname = url.hostname.startsWith('[') ? url.hostname.slice(1, -1) : url.hostname;
  if (isIP(hostname) !== 0) return isPublicAddress(hostname) ? { hostname, isIpLiteral: true } : undefined;
  return isInternalName(hostname) ? undefined : { hostname, isIpLiteral: false };
}

/**
 * Vets one URL before any connection (D2214): an absolute `http:`/`https:` URL with no userinfo, a port the policy
 * allows, and a host that is a public address or a name of no private network. The name's addresses are vetted when
 * it is resolved, on every connection ({@link publicAddressesOf}).
 */
export function vetUrl(target: string, ports: PortPolicy): UrlVerdict {
  if (!URL.canParse(target)) return REFUSED;
  const url = new URL(target);
  const defaultPort = DEFAULT_PORT_OF[url.protocol];
  if (defaultPort === undefined || url.username !== '' || url.password !== '') return REFUSED;
  const port = url.port === '' ? defaultPort : Number(url.port);
  if (!ports.allows(port)) return REFUSED;
  const host = vetHost(url);
  return host === undefined ? REFUSED : { ok: true, url, port, ...host };
}

/**
 * The addresses of `hostname`, or null unless there is at least one and **every** one is public (D2214). NXDOMAIN, a
 * DNS failure and a private address answer alike, so the answer is no oracle of internal names.
 */
export async function publicAddressesOf(hostname: string, resolver: HostResolver): Promise<readonly string[] | null> {
  const addresses = await resolver.resolve(hostname).then(
    (answer) => answer,
    (): readonly string[] => [],
  );
  return addresses.length > 0 && addresses.every(isPublicAddress) ? addresses : null;
}

/**
 * The `lookup` of a connection (D2214): Node calls it for each new socket of a name (an address literal was classified
 * before), so a rebinding name is vetted again every time. No address, or any failure, is `refusal()`.
 */
export function vettedLookup(
  addressesOf: (hostname: string) => Promise<readonly string[]>,
  refusal: () => Error,
): LookupFunction {
  return (hostname, options, callback) => {
    const refuse = (): void => {
      callback(refusal(), '', 0);
    };
    addressesOf(hostname).then((addresses) => {
      const entries = addresses.map((address) => ({ address, family: isIP(address) }));
      const [first] = entries;
      if (first === undefined) refuse();
      // `all` is how Node's happy-eyeballs connect asks; a plain lookup wants one address.
      else if (options.all === true) (callback as (error: null, all: typeof entries) => void)(null, entries);
      else callback(null, first.address, first.family);
    }, refuse);
  };
}
