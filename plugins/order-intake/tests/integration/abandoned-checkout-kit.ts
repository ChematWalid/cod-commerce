import gql from 'graphql-tag';

/** The `abandonedCheckouts` query with every argument (D3468). */
export const ABANDONED_CHECKOUTS = gql`
  query ($storeId: String, $after: String, $first: Int) {
    abandonedCheckouts(storeId: $storeId, after: $after, first: $first) {
      items {
        id
        storeId
        status
        customerName
        phoneE164
        items {
          variantId
          quantity
        }
      }
      nextCursor
    }
  }
`;

/** An `abandonedCheckouts` answer as the tests read it. */
export interface AbandonedPageView {
  readonly abandonedCheckouts: {
    readonly items: readonly { readonly id: string; readonly storeId: string; readonly customerName: string }[];
    readonly nextCursor: string | null;
  };
}
