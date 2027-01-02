import gql from 'graphql-tag';

/** The order detail read model on the Admin API (P4.S3 Task 11, D4306, D4308). */
export const detailAdminApiSchema = gql`
  "A product of a pack: \`quantity\` is what one pack holds, \`shareTotal\` its part of the line's total, whole DZD."
  type CodOrderDetailPackedItem {
    variantId: String!
    productId: String!
    name: String
    sku: String
    quantity: Int!
    shareTotal: Int!
    "Units the buyer refused, of all the packs together; null when none was."
    refusedQuantity: Int
  }

  "A line of an order at the price it was placed at; \`kind\` is \`cart\`, \`gift\` or \`addon\`."
  type CodOrderDetailItem {
    variantId: String!
    productId: String
    name: String
    sku: String
    quantity: Int!
    unitPrice: Int!
    lineTotal: Int!
    "Units the buyer refused; null when none was. A pack tells it on its components."
    refusedQuantity: Int
    originalUnitPrice: Int
    kind: String!
    "What is in one pack; null for a product that is not a pack, or a pack sold before it was recorded."
    contents: [CodOrderPackedUnits!]
    components: [CodOrderDetailPackedItem!]!
    isPack: Boolean!
  }

  "A discount line: \`kind\` \`offer\` (offerId, code) or \`manual\` (id, note, actorId, createdAt)."
  type CodOrderDetailDiscount {
    kind: String!
    amount: Int!
    offerId: String
    code: String
    id: String
    note: String
    actorId: String
    createdAt: DateTime
  }

  "The money of an order in whole DZD; \`shippingPriceSource\` is \`quote\` or \`manual\`."
  type CodOrderDetailTotals {
    subtotal: Int!
    shipping: Int!
    shippingPriceSource: String!
    discountTotal: Int!
    total: Int!
    itemCount: Int!
    "The cash really collected; null while the parcel is out and when it is the total."
    collected: Int
  }

  "A place as the geo directory names it, in Latin and Arabic."
  type CodOrderPlaceName {
    name: String!
    arabicName: String!
  }

  "The buyer; \`phone\` is null for a masked order."
  type CodOrderDetailBuyer {
    name: String!
    phone: String
    wilayaCode: String!
    communeOns: String!
    communeName: CodOrderPlaceName
    address: String
    deliveryType: String!
    note: String
  }

  type CodOrderDetailPills {
    delivery: String!
    payment: String!
  }

  type CodOrderDetailSource {
    channel: String!
    source: String!
    attribution: JSON
  }

  type CodOrderDetailCustomFields {
    values: JSON!
    missingFields: [String!]!
  }

  "An administrator named on the page: a comment's author, a discount's actor, an assignee or who assigned."
  type CodOrderDetailPerson {
    id: String!
    name: String!
  }

  "One assignee change: \`how\` is \`auto\` or \`manual\`, \`reason\` one of the assignment reasons."
  type CodOrderDetailAssignmentChange {
    at: DateTime!
    fromAssigneeId: String
    toAssigneeId: String
    how: String!
    reason: String!
    actorKind: String!
    actorId: String
  }

  "How the order got its assignee (the latest change), its reclaim hops and flag, and the latest changes, newest first."
  type CodOrderDetailAssignment {
    how: String
    reason: String
    ruleId: String
    hops: Int!
    flagged: Boolean!
    assignedAt: DateTime
    history: [CodOrderDetailAssignmentChange!]!
  }

  "The buyer's ban in this business; \`customerId\` names the record the Ban button blocks, set for a viewer who may block."
  type CodOrderDetailStanding {
    isBanned: Boolean!
    banReason: String
    customerId: String
  }

  type CodOrderDetailCapabilities {
    ban: Boolean!
  }

  "The money of an exchange in whole DZD: \`state\` is \`pending\`, \`due\` or \`void\`."
  type CodOrderDetailExchangeMoney {
    credit: Int!
    state: String!
    "What the courier collects from the buyer."
    collect: Int!
    "What the merchant gives back to the buyer once the exchange is delivered."
    owed: Int!
  }

  "The order this one exchanges, the latest exchange of this one, and its money when it is an exchange."
  type CodOrderDetailExchange {
    ofOrderId: String
    siblingOrderId: String
    money: CodOrderDetailExchangeMoney
    "The other order of an exchange that was delivered while its return could not reopen."
    conflictWith: String
  }

  type CodOrderDetailLinkedOrder {
    id: String!
    orderNumber: String
  }

  "A parcel an order could no longer follow, which became an order of its own."
  type CodOrderDetailFoundParcel {
    "Set on an order made for a found parcel."
    firstOrder: CodOrderDetailLinkedOrder
    madeOrders: [CodOrderDetailLinkedOrder!]!
  }

  "What staff recorded once the parcel ended: \`kind\` is \`partly-accepted\`, \`kept-everything\`, \`paid-on-return\` or \`back-unpaid\`, \`cash\` what the courier took, whole DZD."
  type CodOrderDetailAcceptance {
    acceptanceId: String!
    kind: String!
    cash: Int!
  }

  "The order page's shell in one read; \`allowedActions\` are the caller's on this order's store."
  type CodOrderDetail {
    id: String!
    storeId: String!
    orderNumber: String
    createdAt: DateTime!
    status: String!
    customStatus: CodOrderCustomStatus
    isSpam: Boolean!
    scheduledAt: DateTime
    confirmedAt: DateTime
    cancelReasonId: String
    pills: CodOrderDetailPills!
    items: [CodOrderDetailItem!]!
    totals: CodOrderDetailTotals!
    discounts: [CodOrderDetailDiscount!]!
    buyer: CodOrderDetailBuyer!
    "Null when no plugin answers or the viewer may not learn a standing."
    standing: CodOrderDetailStanding
    assigneeId: String
    assignment: CodOrderDetailAssignment!
    "The carrier account chosen for the order; it may no longer exist."
    carrierAccountId: String
    exchange: CodOrderDetailExchange
    foundParcel: CodOrderDetailFoundParcel
    "Null for an order nobody recorded a partial acceptance or a payment on return of."
    acceptance: CodOrderDetailAcceptance
    source: CodOrderDetailSource!
    customFields: CodOrderDetailCustomFields!
    people: [CodOrderDetailPerson!]!
    allowedActions: [String!]!
    editable: Boolean!
    "How far an edit reaches: \`all\`, \`contact\` or \`note-only\`."
    editReach: String!
    "Nobody has said yet whether its parcel was sent: items, delivery and a cancel wait for that answer."
    awaitsParcelAnswer: Boolean!
    "False once the payment is settled: nothing of the order can be edited then."
    paymentEditable: Boolean!
    capabilities: CodOrderDetailCapabilities!
  }

  extend type Query {
    codOrderDetail(id: String!): CodOrderDetail!
  }
`;
