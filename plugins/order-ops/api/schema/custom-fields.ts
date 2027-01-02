import gql from 'graphql-tag';

/** A business's custom order fields and an order's values on the Admin API (D4307). */
export const customFieldsAdminApiSchema = gql`
  type OrderCustomFieldLabel {
    ar: String!
    en: String!
  }

  "A business's custom order field (D4307): \`kind\` is text, number or choice; \`options\` only for choice."
  type OrderCustomFieldDefinition {
    id: String!
    key: String!
    label: OrderCustomFieldLabel!
    kind: String!
    options: [String!]
    required: Boolean!
    active: Boolean!
    sortOrder: Int!
  }

  input OrderCustomFieldLabelInput {
    ar: String!
    en: String!
  }

  input OrderCustomFieldDefinitionInput {
    key: String!
    label: OrderCustomFieldLabelInput!
    kind: String!
    options: [String!]
    required: Boolean!
    active: Boolean!
    sortOrder: Int
  }

  "\`values\` maps field keys to text or numbers; \`missingFields\` are the required, active keys without a value."
  type CodOrderCustomFields {
    values: JSON!
    missingFields: [String!]!
  }

  extend type Query {
    orderCustomFieldDefinitions: [OrderCustomFieldDefinition!]!
    codOrderCustomFields(id: String!): CodOrderCustomFields!
  }

  extend type Mutation {
    "Adds or changes fields by key; a key not named is left as it is."
    saveOrderCustomFieldDefinitions(fields: [OrderCustomFieldDefinitionInput!]!): [OrderCustomFieldDefinition!]!
    "Changes the values named; an empty text clears one, a key left out keeps its value."
    setCodOrderCustomFields(id: String!, values: JSON!): CodOrderCustomFields!
  }
`;
