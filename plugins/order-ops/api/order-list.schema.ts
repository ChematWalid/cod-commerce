import gql from 'graphql-tag';

/**
 * The merchant orders list on the Admin API (D4200), concatenated into `orderOpsAdminApiSchema`. `query` is the list's
 * URL state as JSON, read with the shared `orderListQuerySchema` (D4214) like `GET /orders`; `status` is the
 * `cod_order` state as intake lists it.
 */
export const orderListAdminApiSchema = gql`
  "A buyer phone's ban in the caller's business; the row has none when the caller may not learn it (#525)."
  type CodOrderListStanding {
    isBanned: Boolean!
    banReason: String
  }

  type CodOrderListRow {
    id: String!
    orderId: String!
    orderNumber: String
    storeId: String!
    status: String!
    customStatusId: String
    isSpam: Boolean!
    isDuplicate: Boolean!
    isLost: Boolean!
    "Earlier orders of the buyer's phone in the store when this one was placed, cancelled ones left out (D4212)."
    buyerOrdersBefore: Int!
    assigneeId: String
    wilayaCode: String!
    communeOns: Int!
    address: String
    deliveryType: String!
    phoneE164: String!
    customerName: String!
    itemCount: Int!
    total: Int!
    "The cash the courier collects, or really collected once the parcel ended."
    collect: Int!
    "Where an exchange's money stands: \`pending\`, \`due\` or \`void\`; null on an order that is no exchange."
    exchangeState: String
    "True on an order whose buyer kept only a part of it; null on any other."
    isPartlyAccepted: Boolean
    discountTotal: Int!
    hasDiscount: Boolean!
    source: String!
    channel: String!
    signals: [String!]!
    cancelReasonId: String
    createdAt: DateTime!
    statusSince: DateTime!
    scheduledAt: DateTime
    confirmedAt: DateTime
    standing: CodOrderListStanding
  }

  type CodOrderListPageInfo {
    startCursor: String
    endCursor: String
    hasNextPage: Boolean!
    hasPreviousPage: Boolean!
  }

  "A tab's count; \`capped\` when an assigned-only part reached the cap, so the real number is higher (D4202)."
  type CodOrderTabCount {
    tab: String!
    count: Int!
    capped: Boolean!
  }

  "\`totalCount\` is set for an unfiltered tab only (D4201)."
  type CodOrderListPage {
    items: [CodOrderListRow!]!
    pageInfo: CodOrderListPageInfo!
    totalCount: CodOrderTabCount
  }

  extend type Query {
    codOrderList(query: JSON): CodOrderListPage!
    codOrderCounts(query: JSON): [CodOrderTabCount!]!
  }
`;
