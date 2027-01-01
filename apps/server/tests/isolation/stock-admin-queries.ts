import gql from 'graphql-tag';

const NO_PERMISSION = 'FORBIDDEN';
const REFUSED_FOR_EVERYONE = 'order-ops.vendure-stock-location-refused';

export interface LocationTarget {
  readonly locationId: string;
  readonly channelId: string;
  readonly variantId: string;
}

export const STOCK_OF_VARIANT = gql`
  query ($id: ID!) {
    productVariant(id: $id) {
      stockOnHand
      stockLevels {
        stockOnHand
      }
      stockMovements {
        totalItems
      }
    }
  }
`;

export const STOCK_LOCATIONS = gql`
  query {
    stockLocations {
      items {
        id
        name
      }
    }
  }
`;

export const STOCK_LOCATION = gql`
  query ($id: ID!) {
    stockLocation(id: $id) {
      name
    }
  }
`;

const CREATE = gql`
  mutation ($input: CreateStockLocationInput!) {
    createStockLocation(input: $input) {
      id
    }
  }
`;

const SET_STOCK = gql`
  mutation ($input: [UpdateProductVariantInput!]!) {
    updateProductVariants(input: $input) {
      id
    }
  }
`;

const RENAME = gql`
  mutation ($input: UpdateStockLocationInput!) {
    updateStockLocation(input: $input) {
      id
    }
  }
`;

const DELETE = gql`
  mutation ($input: DeleteStockLocationInput!) {
    deleteStockLocation(input: $input) {
      result
    }
  }
`;

const ASSIGN = gql`
  mutation ($input: AssignStockLocationsToChannelInput!) {
    assignStockLocationsToChannel(input: $input) {
      id
    }
  }
`;

const REMOVE = gql`
  mutation ($input: RemoveStockLocationsFromChannelInput!) {
    removeStockLocationsFromChannel(input: $input) {
      id
    }
  }
`;

const withChannel = ({ locationId, channelId }: LocationTarget) => ({
  input: { stockLocationIds: [locationId], channelId },
});

export const LOCATION_CHANGES = [
  {
    name: 'create a second location',
    code: REFUSED_FOR_EVERYONE,
    document: CREATE,
    variablesOf: () => ({ input: { name: 'Mine' } }),
  },
  {
    name: 'set stock at the shared location',
    code: NO_PERMISSION,
    document: SET_STOCK,
    variablesOf: ({ locationId, variantId }: LocationTarget) => ({
      input: [{ id: variantId, stockLevels: [{ stockLocationId: locationId, stockOnHand: 99 }] }],
    }),
  },
  {
    name: 'rename the shared location',
    code: NO_PERMISSION,
    document: RENAME,
    variablesOf: ({ locationId }: LocationTarget) => ({ input: { id: locationId, name: 'Mine' } }),
  },
  {
    name: 'delete the shared location',
    code: REFUSED_FOR_EVERYONE,
    document: DELETE,
    variablesOf: ({ locationId }: LocationTarget) => ({ input: { id: locationId } }),
  },
  {
    name: 'assign the shared location to a store',
    code: REFUSED_FOR_EVERYONE,
    document: ASSIGN,
    variablesOf: withChannel,
  },
  {
    name: 'remove the shared location from a store',
    code: REFUSED_FOR_EVERYONE,
    document: REMOVE,
    variablesOf: withChannel,
  },
];
