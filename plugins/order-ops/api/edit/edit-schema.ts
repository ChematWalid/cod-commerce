import gql from 'graphql-tag';

/** The order edit on the Admin API (P4.S3 Task 5, D4301, D4309): the preview, the edit and a timeline row's numbers. */
export const orderEditAdminApiSchema = gql`
  "What an order edit recorded, whole DZD; \`qtyChanges\` holds \`variantId:before:after\` per changed variant, \`contentsChanged\` the packs whose choice of products changed."
  type CodOrderEditDiff {
    totalBefore: Int!
    totalAfter: Int!
    shippingBefore: Int!
    shippingAfter: Int!
    shippingSource: String!
    manualDiscount: Int!
    qtyChanges: [String!]!
    contentsChanged: [String!]!
  }

  "An order's money, whole DZD."
  type CodOrderTotals {
    goods: Int!
    shipping: Int!
    discounts: Int!
    total: Int!
  }

  "Units of one variant inside one pack."
  type CodOrderPackedUnits {
    variantId: String!
    quantity: Int!
  }

  type CodOrderEditPreviewLine {
    variantId: String!
    quantity: Int!
    unitPrice: Int!
    lineTotal: Int!
    contents: [CodOrderPackedUnits!]
  }

  "An edit at today's prices: \`delta\` and \`drift\` from the stored total, \`fields\` the i18n ids of what changes; \`before\` and \`drift\` are null when the stored cart has no price today."
  type CodOrderEditPreview {
    before: CodOrderTotals
    after: CodOrderTotals!
    delta: Int!
    drift: Int
    lines: [CodOrderEditPreviewLine!]!
    fields: [String!]!
  }

  "The whole cart and the buyer (without either the order keeps its own) and the total the agent saw; a typed \`shippingPrice\` needs \`shippingPriceSource: manual\`."
  input CodOrderEditInput {
    lines: [CodOrderItemInput!]
    removeAddonOfferIds: [String!]
    client: CodOrderClientInput
    shippingPrice: Int
    shippingPriceSource: String
    expectedTotal: Int!
  }

  extend type Query {
    codOrderEditPreview(id: String!, input: CodOrderEditInput!): CodOrderEditPreview!
  }

  extend type Mutation {
    "Applies the edit when the re-price still equals expectedTotal."
    editCodOrder(id: String!, input: CodOrderEditInput!): CodOrderEditPreview!
  }
`;
