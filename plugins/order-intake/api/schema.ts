import gql from 'graphql-tag';
import { COD_ORDER_PAGE_DEFAULT } from '../domain/constants';

/**
 * The order intake's Admin API (D3419): the merchant lists of COD orders over the `cod_order` read model and of
 * abandoned checkouts (D3422), and the live visitor count (D3423). Our ids are `String` (D1), so a store id or a core
 * order id crosses as decimal text and Vendure's id codec never rewrites it.
 */
export const orderIntakeAdminApiSchema = gql`
  type CodOrderRow {
    id: String!
    orderId: String!
    orderNumber: String
    storeId: String!
    status: String!
    isSpam: Boolean!
    "Another pending order of the same phone and variant lies within the duplicate window (D4512)."
    isDuplicate: Boolean!
    "\`suspicious\` when a flag rule matched at intake (D4605); null otherwise."
    riskLevel: String
    "Why it was flagged: \`RULE:<ruleId>\` per matched rule; empty when not flagged."
    riskReasons: [String!]!
    assigneeId: String
    wilayaCode: String!
    communeOns: Int!
    deliveryType: String!
    phoneE164: String!
    customerName: String!
    itemCount: Int!
    total: Int!
    discountTotal: Int!
    hasDiscount: Boolean!
    source: String!
    channel: String!
    signals: [String!]!
    createdAt: DateTime!
    statusSince: DateTime!
  }

  type CodOrderPage {
    items: [CodOrderRow!]!
    nextCursor: String
  }

  type AbandonedPackedUnits {
    variantId: String!
    quantity: Int!
  }

  type AbandonedCheckoutItem {
    variantId: String!
    quantity: Int!
    contents: [AbandonedPackedUnits!]
  }

  type AbandonedCheckoutRow {
    id: String!
    storeId: String!
    status: String!
    phoneE164: String!
    customerName: String!
    wilayaCode: String!
    communeOns: Int!
    address: String
    stopdesk: Boolean!
    items: [AbandonedCheckoutItem!]!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type AbandonedCheckoutPage {
    items: [AbandonedCheckoutRow!]!
    nextCursor: String
  }

  type LiveSnapshot {
    visitors: Int!
  }

  extend type Query {
    "A page of the business's COD orders, newest first; \`after\` is the \`nextCursor\` of the previous page, \`isDuplicate\` keeps only (or drops) duplicates."
    codOrders(storeId: String, status: String, isDuplicate: Boolean, after: String, first: Int = ${String(COD_ORDER_PAGE_DEFAULT)}): CodOrderPage!
    "A page of the business's abandoned checkouts, newest first (D3422); converted ones are left out."
    abandonedCheckouts(storeId: String, after: String, first: Int = ${String(COD_ORDER_PAGE_DEFAULT)}): AbandonedCheckoutPage!
    "The devices seen within the last minute on the store, or on every store the caller may view (D3423)."
    liveSnapshot(storeId: String): LiveSnapshot!
  }
`;
