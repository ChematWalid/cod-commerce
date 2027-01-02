import gql from 'graphql-tag';

/** The order actions (confirm, cancel, status, schedule, trust, spam) on the Admin API. */
export const actionsAdminApiSchema = gql`
  type CodOrderCustomStatus {
    id: String!
    name: String!
    color: String!
  }

  type PreConfirmWarning {
    checkId: String!
    message: String!
    lines: [String!]!
  }

  "An order after an action; \`id\` is the public order id, \`status\` the API's lowercase status."
  type CodOrderActionResult {
    id: String!
    orderNumber: String
    storeId: String!
    status: String!
    customStatus: CodOrderCustomStatus
    statusSince: DateTime!
    scheduledAt: DateTime
    confirmedAt: DateTime
    cancelReasonId: String
    isSpam: Boolean!
    warnings: [PreConfirmWarning!]!
  }

  input CancelCodOrderInput {
    cancelReasonId: String
    note: String
    "The order's parcels in doubt that were never sent; naming one also needs orders.parcels.settle-doubt."
    neverSentParcelIds: [String!]
  }

  extend type Mutation {
    confirmCodOrder(id: String!): CodOrderActionResult!
    cancelCodOrder(id: String!, input: CancelCodOrderInput): CodOrderActionResult!
    "\`pending\` restores, \`confirmed\` confirms, \`canceled\` cancels; any other text names a custom order status."
    setCodOrderStatus(id: String!, status: String!): CodOrderActionResult!
    "\`scheduleDate\` is an ISO 8601 instant in the future."
    scheduleCodOrder(id: String!, scheduleDate: String!): CodOrderActionResult!
    trustCodOrderDevice(id: String!): CodOrderActionResult!
    markCodOrderSpam(id: String!): CodOrderActionResult!
    unmarkCodOrderSpam(id: String!): CodOrderActionResult!
  }
`;
