import gql from 'graphql-tag';

/** Manual discounts (D4303) and the order form's delivery options on the Admin API (P4.S3 Task 6). */
export const discountsAdminApiSchema = gql`
  "A manual discount row; \`actorId\` is the administrator who added it."
  type CodOrderManualDiscount {
    id: String!
    amount: Int!
    note: String!
    actorId: String!
    createdAt: DateTime!
  }

  type CodOrderManualDiscountAdded {
    discount: CodOrderManualDiscount!
    totals: CodOrderTotals!
  }

  "\`amount\` and \`expectedTotal\` (the order total the agent saw) in whole DZD."
  input CodOrderManualDiscountInput {
    amount: Int!
    note: String!
    expectedTotal: Int!
  }

  "\`source\` is commune, wilaya or null; \`resolved\` false when the store does not deliver there."
  type CodOrderShippingQuote {
    price: Int!
    source: String
    resolved: Boolean!
  }

  input CodOrderShippingQuoteInput {
    provinceCode: String!
    townOns: Int
    stopdesk: Boolean!
  }

  type CodOrderStopdeskCommune {
    id: String!
    codeOns: Int!
    name: String!
    arabicName: String!
  }

  extend type Query {
    codOrderShippingQuote(id: String!, input: CodOrderShippingQuoteInput!): CodOrderShippingQuote!
    "The stop-desk communes of the wilaya the active store offers."
    codOrderStopdeskOptions(provinceCode: String!): [CodOrderStopdeskCommune!]!
  }

  extend type Mutation {
    "Only before dispatch; MANUAL_DISCOUNT_EXCEEDS_GOODS when the discounts would pass the goods after offers."
    addCodOrderDiscount(id: String!, input: CodOrderManualDiscountInput!): CodOrderManualDiscountAdded!
    "ORDER_TOTAL_CHANGED when the order's total is no longer expectedTotal."
    removeCodOrderDiscount(id: String!, discountId: String!, expectedTotal: Int!): CodOrderTotals!
  }
`;
