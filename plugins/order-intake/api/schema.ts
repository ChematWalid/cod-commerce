import gql from 'graphql-tag';
import { COD_ORDER_PAGE_DEFAULT } from '../domain/constants';

/**
 * The order intake's Admin API (D3419): the merchant lists of COD orders over the `cod_order` read model and of
 * abandoned checkouts (D3422). Our ids are `String` (D1), so a store id or a core order id crosses as decimal text and
 * Vendure's id codec never rewrites it.
 */
export const orderIntakeAdminApiSchema = gql`
  type CodOrderRow {
    id: String!
    orderId: String!
    orderNumber: String
    storeId: String!
    status: String!
    isSpam: Boolean!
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

  type AbandonedCheckoutItem {
    variantId: String!
    quantity: Int!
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

  extend type Query {
    "A page of the business's COD orders, newest first; \`after\` is the \`nextCursor\` of the previous page."
    codOrders(storeId: String, status: String, after: String, first: Int = ${String(COD_ORDER_PAGE_DEFAULT)}): CodOrderPage!
    "A page of the business's abandoned checkouts, newest first (D3422); converted ones are left out."
    abandonedCheckouts(storeId: String, after: String, first: Int = ${String(COD_ORDER_PAGE_DEFAULT)}): AbandonedCheckoutPage!
  }
`;
