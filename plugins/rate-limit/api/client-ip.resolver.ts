import { canonicalClientAddress } from './client-address';
import { INTERNAL_CLIENT_KEY_PREFIX, UNKNOWN_CLIENT } from '../domain/constants';
import type { RateLimitPolicyName } from '../domain/policies';

/** What the internal-only middleware verified about a signed request (D111): its key id, store and named buyer. */
export interface SignedClient {
  readonly kid: string;
  readonly storeId?: string;
  readonly clientIp?: string;
}

/** The parts of an HTTP request the resolver reads; Express's `Request` fits. */
export interface ClientRequest {
  readonly ip: string | undefined;
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
  /** Set only by the internal-only middleware once the signature verified; never a header a client sends. */
  readonly internalAuth?: SignedClient;
}

/** The bucket a request takes its token from. */
export interface RateLimitKey {
  readonly policy: RateLimitPolicyName;
  readonly key: string;
}

/**
 * The handler policies a signed request that names no buyer moves onto a per-signer, per-store bucket, and that
 * bucket's policy. Cacheable catalog reads go to the high `storefront-render` bucket (D3213); storefront quotes go to
 * their own `storefront-quote-store` bucket, never the render one (D3302), abandoned-checkout sends to
 * `storefront-abandoned-store` (D3422), and page views and beacons to `storefront-visitor-signer` (D3410). A strict
 * policy (login, reset, OTP, tokens, sign-up) is absent: it must never
 * be loosened just because the storefront sent no buyer address.
 */
const SIGNER_BUCKETS: ReadonlyMap<RateLimitPolicyName, RateLimitPolicyName> = new Map<
  RateLimitPolicyName,
  RateLimitPolicyName
>([
  ['storefront-read', 'storefront-render'],
  ['storefront-quote', 'storefront-quote-store'],
  ['storefront-abandoned', 'storefront-abandoned-store'],
  ['storefront-visitor-ip', 'storefront-visitor-signer'],
  ['storefront-client-event-ip', 'storefront-client-event-signer'],
]);

/** The bucket of a signer: per key id and, when the signature named one, per store. */
function signerKeyOf(signer: SignedClient): string {
  const storeId = signer.storeId?.trim();
  const base = `${INTERNAL_CLIENT_KEY_PREFIX}${signer.kid}`;
  return storeId === undefined || storeId === '' ? base : `${base}:${storeId}`;
}

/**
 * Decides which address a request is limited by (D31). `req.ip` is what Express derives with `trustProxy: 1`:
 * the last `X-Forwarded-For` hop when the header is present (a client can prepend entries but not change that
 * hop), else the socket address. Behind the edge that hop is the edge's own address, so production names the
 * header the edge sets (`cf-connecting-ip`) and boot requires it. With no header configured `req.ip` is used
 * and a client-sent header is ignored. A configured header is only believed when it holds one valid address;
 * the origin must not be reachable except through the edge, or the header can be forged.
 */
export class ClientIpResolver {
  private readonly header: string;

  constructor(header: string) {
    this.header = header.trim().toLowerCase();
  }

  /**
   * The address to key `request` by. A signed storefront call names its buyer in `internalAuth.clientIp`, covered by
   * the signature, and that address wins: otherwise every buyer would share the storefront's address (D3213).
   */
  resolve(request: ClientRequest): string {
    const signed = this.signedClientIp(request);
    if (signed !== undefined) {
      return signed;
    }
    const fromHeader = this.fromHeader(request);
    if (fromHeader !== undefined) {
      return fromHeader;
    }
    return request.ip === undefined || request.ip === ''
      ? UNKNOWN_CLIENT
      : (canonicalClientAddress(request.ip) ?? request.ip);
  }

  /**
   * The bucket of `request` under the handler's `policy`. A signed catalog read that names no buyer is a storefront
   * server render: it is keyed by its signing key and store under the high `storefront-render` policy, so renders
   * never spend a buyer's tokens and one flooded store cannot drain another store's renders (D3213). A signed quote
   * that names no buyer is keyed the same way under `storefront-quote-store` (D3302). Every other policy keeps its own
   * capacity, keyed as usual.
   */
  limitKeyOf(request: ClientRequest, policy: RateLimitPolicyName): RateLimitKey {
    const signer = request.internalAuth;
    const signerPolicy = SIGNER_BUCKETS.get(policy);
    if (signer !== undefined && signerPolicy !== undefined && this.signedClientIp(request) === undefined) {
      return { policy: signerPolicy, key: signerKeyOf(signer) };
    }
    return { policy, key: this.resolve(request) };
  }

  private signedClientIp(request: ClientRequest): string | undefined {
    const candidate = request.internalAuth?.clientIp;
    return candidate === undefined ? undefined : (canonicalClientAddress(candidate) ?? undefined);
  }

  private fromHeader(request: ClientRequest): string | undefined {
    if (this.header === '') {
      return undefined;
    }
    const value = request.headers[this.header];
    if (typeof value !== 'string') {
      return undefined;
    }
    return canonicalClientAddress(value) ?? undefined;
  }
}
