/**
 * The guard on outbound calls to an address a merchant chose (D2214, D5122). Exported only as
 * `@cod/shared/outbound-guard`, never from the package index, so `node:net` and `node:dns` stay out of browser bundles.
 */
export { isPublicAddress } from './ip-address';
export {
  type HostResolver,
  type PortPolicy,
  publicAddressesOf,
  SYSTEM_RESOLVER,
  type UrlVerdict,
  type VettedUrl,
  vettedLookup,
  vetUrl,
} from './ssrf';
