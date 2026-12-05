import gql from 'graphql-tag';

/**
 * The orders export on the Admin API (D4209), concatenated into `orderOpsAdminApiSchema`. `input` is
 * `POST /orders/export`'s body as JSON, read with the shared `orderExportBodySchema`.
 */
export const orderExportAdminApiSchema = gql`
  "An order export; \`downloadUrl\` is a fresh presigned link once the file is written."
  type CodOrderExport {
    id: String!
    status: String!
    format: String!
    rowCount: Int!
    downloadUrl: String
    errorCode: String
  }

  extend type Mutation {
    startCodOrderExport(input: JSON!): CodOrderExport!
  }

  extend type Query {
    codOrderExport(id: String!): CodOrderExport!
  }
`;
