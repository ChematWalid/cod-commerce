import gql from 'graphql-tag';

/** Cancel reasons, custom statuses and the order settings on the Admin API. */
export const settingsAdminApiSchema = gql`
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
    carrierSilenceDays: Int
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
    carrierSilenceDays: Int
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
