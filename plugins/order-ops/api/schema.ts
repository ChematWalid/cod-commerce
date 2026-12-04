import gql from 'graphql-tag';

/**
 * Order-ops' settings on the Admin API, the same actions as the REST routes. Ids are snowflakes as `String` (ADR
 * 0003). A colour is one of the nine `STATUS_COLORS` names and a kind `order` or `label`, both `String`, checked by the
 * shared schemas. `orderCount` is set on the `cancelReasons` list and the seed's answer only.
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
    kind: String
    description: String
    isActive: Boolean
  }

  input OrderSettingsInput {
    requireCancelReason: Boolean!
    useLabelStatuses: Boolean!
  }

  extend type Query {
    cancelReasons: [CancelReason!]!
    customStatuses: [CustomStatus!]!
    orderSettings: OrderSettings!
  }

  extend type Mutation {
    createCancelReason(input: CreateCancelReasonInput!): CancelReason!
    updateCancelReason(id: String!, input: UpdateCancelReasonInput!): CancelReason!
    archiveCancelReason(id: String!): CancelReason!
    seedSuggestedCancelReasons: [CancelReason!]!
    createCustomStatus(input: CreateCustomStatusInput!): CustomStatus!
    updateCustomStatus(id: String!, input: UpdateCustomStatusInput!): CustomStatus!
    updateOrderSettings(input: OrderSettingsInput!): OrderSettings!
  }
`;
