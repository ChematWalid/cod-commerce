import gql from 'graphql-tag';

/** A buyer's history by the order's own phone and the contact edit on the Admin API (P4.S3 Task 8, D4305). */
export const clientHistoryAdminApiSchema = gql`
  "One order of a buyer's history: \`status\` is the \`cod_order\` state."
  type CodOrderClientHistoryOrder {
    id: String!
    orderNumber: String
    status: String!
    total: Int!
    createdAt: DateTime!
  }

  "A buyer's orders across the business, by the order's phone; \`latest\` holds only orders the caller may list."
  type CodOrderClientHistory {
    orders: Int!
    delivered: Int!
    returned: Int!
    cancelled: Int!
    latest: [CodOrderClientHistoryOrder!]!
  }

  "The buyer's new name, phone and address (omitted keeps it, null clears it); \`expectedTotal\` defaults to the stored total."
  input CodOrderContactInput {
    name: String!
    phone: String!
    address: String
    expectedTotal: Int
  }

  "A contact edit's preview; \`carrierNotified\` is false until the carrier is told (P5)."
  type CodOrderContactEdit {
    before: CodOrderTotals!
    after: CodOrderTotals!
    delta: Int!
    drift: Int!
    lines: [CodOrderEditPreviewLine!]!
    fields: [String!]!
    carrierNotified: Boolean!
  }

  extend type Query {
    "A \`phone\` is only a check: anything but the order's own is refused."
    codOrderClientHistory(orderId: String!, phone: String): CodOrderClientHistory!
  }

  extend type Mutation {
    "Changes the buyer's name, phone and address until delivery; the cart, delivery and note stay."
    editCodOrderContact(id: String!, input: CodOrderContactInput!): CodOrderContactEdit!
  }
`;
