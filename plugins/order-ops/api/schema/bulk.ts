import gql from 'graphql-tag';

/** The bulk status change (D4210): one outcome per order. */
export const bulkAdminApiSchema = gql`
  "One order's outcome of a bulk change; \`code\` is the refusal's when \`ok\` is false (D4210)."
  type CodOrderBulkResult {
    id: String!
    ok: Boolean!
    code: String
    "What the checks said of an order this change confirmed."
    warnings: [PreConfirmWarning!]
  }

  "\`POST /orders/bulk\`'s body: a cancel reason or note goes with \`canceled\` only."
  input BulkSetCodOrderStatusInput {
    ids: [String!]!
    status: String!
    cancelReasonId: String
    note: String
  }

  extend type Mutation {
    bulkSetCodOrderStatus(input: BulkSetCodOrderStatusInput!): [CodOrderBulkResult!]!
  }
`;
