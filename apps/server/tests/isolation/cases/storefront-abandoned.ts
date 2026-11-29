import { randomUUID } from 'node:crypto';
import { ALGER, ALGER_CENTRE } from '../delivery-pricing-operations';
import type { StorefrontCall, StorefrontIsolationCase, StorefrontPair, StorefrontSigning } from './storefront-types';

/**
 * The P3 isolation cells of the abandoned checkout (P3.S4b, D3422): `POST /store/abandoned-checkouts` upserts a row in
 * the store the internal signature covers, never one the body or a header names. The answer carries only the row's id
 * and status, so the body-ids cell reads that it names none of the victim's ids; the row itself is checked to carry
 * the attacker's business by `abandoned-checkout.int.test.ts`. Each cell runs from A against B and from B against A.
 */

const ABANDONED = 'POST /store/abandoned-checkouts';
const ABANDONED_PATH = '/store/abandoned-checkouts';
/** An upsert answers 200 with the row (D3422). */
const UPSERTED_STATUS = 200;
/** Synthetic buyer mobile. */
const BUYER_PHONE = '0555000778';

/** A form of one unit of `variantId`, with `extra` keys beside the contract's; each has a new device. */
const formOf = (variantId: string, extra: Readonly<Record<string, unknown>> = {}): Record<string, unknown> => ({
  deviceId: randomUUID(),
  stopdesk: false,
  orderClient: { name: 'Isolation Buyer', phone: BUYER_PHONE, provinceCode: ALGER, townOns: String(ALGER_CENTRE) },
  orderItems: [{ variantId, quantity: 1 }],
  ...extra,
});

const sendOf = (
  variantId: string,
  signing: StorefrontSigning,
  extra: Readonly<Record<string, unknown>> = {},
): StorefrontCall => ({ path: ABANDONED_PATH, method: 'POST', body: formOf(variantId, extra), signing });

const victimIds = (pair: StorefrontPair): string[] => [pair.victim.storeId, pair.victim.businessId];

/** Every abandoned-checkout cell of the P3 storefront isolation matrix. */
export const STOREFRONT_ABANDONED_CASES: readonly StorefrontIsolationCase[] = [
  {
    id: 'storefront.abandoned-body-store-ignored',
    endpoint: ABANDONED,
    title: "A's signed abandoned checkout naming B's store and business in its body is kept in A's store",
    call: (pair) =>
      sendOf(
        pair.attacker.variantId,
        { kind: 'signed', storeId: pair.attacker.storeId },
        {
          storeId: pair.victim.storeId,
          businessId: pair.victim.businessId,
        },
      ),
    expect: { kind: 'answers', status: UPSERTED_STATUS, shows: () => ['"status":"abandoned"'], hides: victimIds },
    reachesGuard: true,
  },
  {
    id: 'storefront.abandoned-unsigned-store-header',
    endpoint: ABANDONED,
    title: 'An unsigned abandoned checkout with x-store-id = B: 404 from the middleware',
    call: (pair) => sendOf(pair.victim.variantId, { kind: 'unsigned', storeHeader: pair.victim.storeId }),
    expect: { kind: 'refused' },
    reachesGuard: false,
  },
  {
    id: 'storefront.abandoned-swapped-store-header',
    endpoint: ABANDONED,
    title: 'An abandoned checkout signed for A whose x-store-id is swapped to B: 404, the signature covers the store',
    call: (pair) =>
      sendOf(pair.victim.variantId, {
        kind: 'signed',
        storeId: pair.attacker.storeId,
        storeHeader: pair.victim.storeId,
      }),
    expect: { kind: 'refused' },
    reachesGuard: false,
  },
];
