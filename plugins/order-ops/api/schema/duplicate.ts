import gql from 'graphql-tag';

/** Duplicating an order and creating one by hand on the Admin API. */
export const duplicateAdminApiSchema = gql`
  "A buyer as a merchant enters one; \`deliveryType\` is \`home\` or \`stopdesk\`."
  type CodOrderClient {
    name: String!
    phone: String!
    wilayaCode: String!
    communeOns: String!
    address: String
    deliveryType: String!
    note: String
  }

  type CodOrderDuplicateItem {
    variantId: String!
    productId: String
    quantity: Int!
    contents: [CodOrderPackedUnits!]
  }

  type CodOrderOriginalTotal {
    total: Int!
  }

  "Why a line cannot be ordered today; \`line\` is the index of the line as sent, for a pack."
  type CodOrderLineProblem {
    variantId: String!
    reason: String!
    line: Int
  }

  "Today's price of the cart's available lines, whole DZD: final only when lineProblems is empty and deliveryPriced is true."
  type CodOrderCalculatedTotals {
    total: Int!
    shipping: Int!
    discounts: Int!
    lineProblems: [CodOrderLineProblem!]!
    deliveryPriced: Boolean!
  }

  "The duplicate form's start: \`deliveryAgentId\` is the source order's carrier account, which the copy takes; it may no longer exist."
  type CodOrderDuplicatePrefill {
    client: CodOrderClient!
    items: [CodOrderDuplicateItem!]!
    deliveryAgentId: String
    original: CodOrderOriginalTotal!
    calculated: CodOrderCalculatedTotals!
    copiedFrom: String
  }

  type DuplicatedCodOrder {
    id: String!
    orderNumber: String!
    status: String!
  }

  type CodOrderPreConfirmBlock {
    checkId: String!
    reason: String!
  }

  type CodOrderPreConfirm {
    warnings: [PreConfirmWarning!]!
    blocked: CodOrderPreConfirmBlock
  }

  input CodOrderClientInput {
    name: String!
    phone: String!
    wilayaCode: String!
    communeOns: String!
    address: String
    deliveryType: String!
    note: String
  }

  input CodOrderPackedUnitsInput {
    variantId: String!
    quantity: Int!
  }

  "A line of a pack names what is in one pack in \`contents\`; any other line leaves it out."
  input CodOrderItemInput {
    variantId: String!
    quantity: Int!
    productId: String
    contents: [CodOrderPackedUnitsInput!]
  }

  "No price or total: the order is placed at the server's calculated total."
  input DuplicateCodOrderInput {
    orderClient: CodOrderClientInput!
    orderItems: [CodOrderItemInput!]!
  }

  extend type Query {
    codOrderDuplicatePrefill(id: String!): CodOrderDuplicatePrefill!
    codOrderPreConfirm(id: String!): CodOrderPreConfirm!
  }

  extend type Mutation {
    "Places the copy once per idempotencyKey (a uuid the form makes once); a retry answers the same order."
    duplicateCodOrder(id: String!, input: DuplicateCodOrderInput!, idempotencyKey: String!): DuplicatedCodOrder!
  }

  "A new order in the active store \`storeId\`; no price: \`expectedTotal\` is the total the agent saw."
  input CreateCodOrderInput {
    storeId: String!
    orderClient: CodOrderClientInput!
    orderItems: [CodOrderItemInput!]!
    expectedTotal: Int!
  }

  input CodOrderQuoteInput {
    storeId: String!
    orderClient: CodOrderClientInput!
    orderItems: [CodOrderItemInput!]!
  }

  extend type Query {
    "The create form's live total; writes nothing."
    codOrderQuote(input: CodOrderQuoteInput!): CodOrderCalculatedTotals!
  }

  extend type Mutation {
    "Places a new unassigned order at the calculated total once per idempotencyKey; ORDER_TOTAL_CHANGED when it is not expectedTotal: re-quote with codOrderQuote."
    createCodOrder(input: CreateCodOrderInput!, idempotencyKey: String!): DuplicatedCodOrder!
  }
`;
