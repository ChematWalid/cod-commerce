import gql from 'graphql-tag';

export interface LocationTarget {
  readonly locationId: string;
  readonly channelId: string;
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
    name: 'rename',
    document: RENAME,
    variablesOf: ({ locationId }: LocationTarget) => ({ input: { id: locationId, name: 'Mine' } }),
  },
  {
    name: 'delete',
    document: DELETE,
    variablesOf: ({ locationId }: LocationTarget) => ({ input: { id: locationId } }),
  },
  { name: 'assign', document: ASSIGN, variablesOf: withChannel },
  { name: 'remove', document: REMOVE, variablesOf: withChannel },
];
