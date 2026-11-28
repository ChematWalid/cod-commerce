/**
 * The shapes of the P3 storefront isolation cells (P3.S2, P3.S3): what each business holds, how a call is sent and
 * signed, and what must come back. The cells are in `storefront-catalog.ts` and `storefront-quote.ts`.
 */

/** What one business's first store shows on the storefront, read back by the P3 world after seeding. */
export interface StorefrontHoldings {
  readonly storeId: string;
  /** The names of the store's listed products. */
  readonly names: readonly string[];
  /** A listed product's slug and name. */
  readonly productSlug: string;
  readonly productName: string;
  /** A word of that product's name, which the store's search finds it by. */
  readonly searchTerm: string;
  /** A visible collection's slug. */
  readonly collectionSlug: string;
  /** The core ids of that listed product and of its first variant, which the quotes take (P3.S3). */
  readonly productId: string;
  readonly variantId: string;
  /** A second store of the same business, which lists none of the first store's products. */
  readonly siblingStoreId: string;
}

/** The two stores of one run: the caller's and the one it reaches for. */
export interface StorefrontPair {
  readonly attacker: StorefrontHoldings;
  readonly victim: StorefrontHoldings;
}

/**
 * How a call is sent: unsigned, or signed for `storeId` (none: a signature that covers no store). `storeHeader` is an
 * `x-store-id` sent beside it, replacing the signed one when both are set.
 */
export type StorefrontSigning =
  | { readonly kind: 'unsigned'; readonly storeHeader?: string }
  | { readonly kind: 'signed'; readonly storeId?: string; readonly storeHeader?: string };

/** One call of the storefront API: a GET unless it says otherwise. */
export interface StorefrontCall {
  /** The path and query exactly as sent and signed. */
  readonly path: string;
  readonly method?: 'GET' | 'POST';
  /** A POST's body, sent and signed as JSON. */
  readonly body?: unknown;
  readonly signing: StorefrontSigning;
}

/** What the caller must get back. */
export type StorefrontExpectation =
  /** 404 with an empty body: no route, store or row is confirmed. */
  | { readonly kind: 'refused' }
  /** 200 holding every `shows` value and none of the `hides` values. */
  | {
      readonly kind: 'answers';
      readonly shows: (pair: StorefrontPair) => readonly string[];
      readonly hides: (pair: StorefrontPair) => readonly string[];
    }
  /**
   * 200 with the very body its control gets: the same request naming ids no store holds, so the answer tells a foreign
   * id from an unknown one in nothing. `echoes` pairs each id the call sent with the control's id in its place, where
   * the answer may repeat what it was sent.
   */
  | {
      readonly kind: 'matches';
      readonly control: (pair: StorefrontPair) => StorefrontCall;
      readonly echoes?: (pair: StorefrontPair) => readonly (readonly [sent: string, control: string])[];
    };

/** One cell: a route, a call and what must come back. */
export interface StorefrontIsolationCase {
  readonly id: string;
  /** The declared route, as `GET /store/...` or `POST /store/...`. */
  readonly endpoint: string;
  readonly title: string;
  readonly call: (pair: StorefrontPair) => StorefrontCall;
  readonly expect: StorefrontExpectation;
  /**
   * Whether the call passes the internal-only middleware and reaches `StorefrontStoreGuard`; an unsigned or forged
   * store header must never reach it.
   */
  readonly reachesGuard: boolean;
}
