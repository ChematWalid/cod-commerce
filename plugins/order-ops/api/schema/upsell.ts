import gql from 'graphql-tag';

/** The agent upsell on the Admin API (P4.S3 Task 7, D4304); the Switch is `editCodOrder`. */
export const upsellAdminApiSchema = gql`
  "One upsell row; \`kind\` is now, tier or free_delivery; \`delta\` is \`total\` minus the stored total, whole DZD."
  type CodOrderOfferOption {
    kind: String!
    quantity: Int!
    total: Int!
    delta: Int!
    closest: Boolean!
    freeDelivery: Boolean!
  }

  "\`unavailable\` is multi-line for an order of several products, a gift or an add-on, and not-editable for an order past editing."
  type CodOrderOfferOptions {
    now: CodOrderOfferOption!
    options: [CodOrderOfferOption!]!
    unavailable: String
  }

  "A cart to price as an edit of the order, with its own buyer and delivery."
  input CodOrderCartInput {
    lines: [CodOrderItemInput!]!
    removeAddonOfferIds: [String!]
  }

  extend type Query {
    codOrderOfferOptions(id: String!): CodOrderOfferOptions!
    codOrderRepricePreview(id: String!, cart: CodOrderCartInput!): CodOrderEditPreview!
  }
`;
