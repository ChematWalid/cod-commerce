import gql from 'graphql-tag';

/** An order's timeline and staff comments on the Admin API. */
export const timelineAdminApiSchema = gql`
  "One \`statusHistory\` stage: when it began, its API status, its length in ms (the current stage until now)."
  type CodOrderStatusStage {
    date: DateTime!
    status: String!
    duration: Float!
  }

  "One timeline row: API statuses, the acting administrator's id, and its ids, times, changed field names and note."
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
    "An order edit's numbers (D4309); null on every other row."
    diff: CodOrderEditDiff
    "The other order of a merge (P4.S5b): the merged one on the kept order, the kept one on the cancelled order."
    mergedWith: String
    "The other order of an exchange (P5.S3), on the row that links the two."
    exchangeWith: String
    "What an exchange's row warns of, such as a return that could not reopen; null on a plain link."
    exchangeCode: String
    "What a return's row says happened to it: open, processed, void, reversed, paid-first or refused-first; null on every other row."
    returnState: String
    "What staff wrote when they dealt with a parcel by hand; null on every other row."
    note: String
    "The products of that parcel that were counted after it was sent: was each already back at its last count?"
    atLastCount: [CodOrderGoodsAtCount!]!
  }

  type CodOrderGoodsAtCount {
    name: String!
    wasBack: Boolean!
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

  extend type Query {
    codOrderTimeline(id: String!): CodOrderTimeline!
    codOrderComments(id: String!): [CodOrderComment!]!
  }

  extend type Mutation {
    addCodOrderComment(id: String!, body: String!): CodOrderComment!
    "Soft-deletes the comment; true once deleted."
    deleteCodOrderComment(id: String!, commentId: String!): Boolean!
  }
`;
