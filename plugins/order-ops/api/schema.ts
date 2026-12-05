import gql from 'graphql-tag';
import { orderExportAdminApiSchema } from './order-export.schema';
import { orderListAdminApiSchema } from './order-list.schema';

/**
 * Order-ops' settings and order actions on the Admin API, the same actions as the REST routes. Ids are snowflakes as
 * `String` (ADR 0003). A colour is one of the nine `STATUS_COLORS` names and a kind `order` or `label`, both `String`,
 * checked by the shared schemas. `orderCount` is set on the `cancelReasons` list and the seed's answer only.
 */
export const orderOpsAdminApiSchema = gql`
  type CancelReason {
    id: String!
    name: String!
    color: String!
    askForNote: Boolean!
    archived: Boolean!
    sortOrder: Int!
    orderCount: Int
  }

  type CustomStatus {
    id: String!
    kind: String!
    name: String!
    description: String!
    color: String!
    isActive: Boolean!
  }

  type OrderSettings {
    requireCancelReason: Boolean!
    useLabelStatuses: Boolean!
  }

  input CreateCancelReasonInput {
    name: String!
    color: String!
    askForNote: Boolean
  }

  input UpdateCancelReasonInput {
    name: String
    color: String
    askForNote: Boolean
  }

  input CreateCustomStatusInput {
    name: String!
    color: String!
    kind: String
    description: String
    isActive: Boolean
  }

  input UpdateCustomStatusInput {
    name: String
    color: String
    description: String
    isActive: Boolean
  }

  input OrderSettingsInput {
    requireCancelReason: Boolean!
    useLabelStatuses: Boolean!
  }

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

  "One \`statusHistory\` stage: when it began, its API status, its length in ms (the current stage until now)."
  type CodOrderStatusStage {
    date: DateTime!
    status: String!
    duration: Float!
  }

  "One timeline row: API statuses, the acting administrator's id, and its ids, times and changed field names."
  type CodOrderTimelineEvent {
    at: DateTime!
    kind: String!
    from: String
    to: String
    actorKind: String!
    actorId: String
    commentId: String
    cancelReasonId: String
    scheduledAt: DateTime
    changedFields: [String!]!
  }

  type CodOrderTimeline {
    statusHistory: [CodOrderStatusStage!]!
    events: [CodOrderTimelineEvent!]!
  }

  "A staff comment; \`authorId\` is the administrator who wrote it."
  type CodOrderComment {
    id: String!
    body: String!
    authorId: String!
    createdAt: DateTime!
  }

  input CancelCodOrderInput {
    cancelReasonId: String
    note: String
  }

  extend type Query {
    cancelReasons: [CancelReason!]!
    customStatuses: [CustomStatus!]!
    orderSettings: OrderSettings!
    codOrderTimeline(id: String!): CodOrderTimeline!
    codOrderComments(id: String!): [CodOrderComment!]!
  }

  extend type Mutation {
    createCancelReason(input: CreateCancelReasonInput!): CancelReason!
    updateCancelReason(id: String!, input: UpdateCancelReasonInput!): CancelReason!
    archiveCancelReason(id: String!): CancelReason!
    seedSuggestedCancelReasons: [CancelReason!]!
    createCustomStatus(input: CreateCustomStatusInput!): CustomStatus!
    updateCustomStatus(id: String!, input: UpdateCustomStatusInput!): CustomStatus!
    updateOrderSettings(input: OrderSettingsInput!): OrderSettings!
    confirmCodOrder(id: String!): CodOrderActionResult!
    cancelCodOrder(id: String!, input: CancelCodOrderInput): CodOrderActionResult!
    "\`pending\` restores, \`confirmed\` confirms, \`canceled\` cancels; any other text names a custom order status."
    setCodOrderStatus(id: String!, status: String!): CodOrderActionResult!
    "\`scheduleDate\` is an ISO 8601 instant in the future."
    scheduleCodOrder(id: String!, scheduleDate: String!): CodOrderActionResult!
    trustCodOrderDevice(id: String!): CodOrderActionResult!
    markCodOrderSpam(id: String!): CodOrderActionResult!
    addCodOrderComment(id: String!, body: String!): CodOrderComment!
    "Soft-deletes the comment; true once deleted."
    deleteCodOrderComment(id: String!, commentId: String!): Boolean!
  }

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
  }

  type CodOrderOriginalTotal {
    total: Int!
  }

  "Today's price of the cart's available lines, whole DZD: final only when unavailableVariantIds is empty and deliveryPriced is true."
  type CodOrderCalculatedTotals {
    total: Int!
    shipping: Int!
    discounts: Int!
    unavailableVariantIds: [String!]!
    deliveryPriced: Boolean!
  }

  "The duplicate form's start: \`deliveryAgentId\` is null until delivery agents exist (P5)."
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

  input CodOrderItemInput {
    variantId: String!
    quantity: Int!
    productId: String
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
    duplicateCodOrder(id: String!, input: DuplicateCodOrderInput!): DuplicatedCodOrder!
  }

  ${orderListAdminApiSchema}

  ${orderExportAdminApiSchema}

  "One order's outcome of a bulk change; \`code\` is the refusal's when \`ok\` is false (D4210)."
  type CodOrderBulkResult {
    id: String!
    ok: Boolean!
    code: String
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
