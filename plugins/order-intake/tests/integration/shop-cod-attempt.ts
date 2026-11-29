import type { StoreFixture } from '@cod/testing';
import type { SimpleGraphQLClient } from '@vendure/testing';
import gql from 'graphql-tag';
import { COD_PAYMENT_METHOD_CODE } from '../../domain/constants';

const ADD_ITEM = gql`
  mutation ($variantId: ID!) {
    addItemToOrder(productVariantId: $variantId, quantity: 1) {
      ... on Order {
        id
      }
      ... on ErrorResult {
        errorCode
      }
    }
  }
`;
const SET_CUSTOMER = gql`
  mutation {
    setCustomerForOrder(input: { emailAddress: "shopper@buyers.invalid", firstName: "Shop", lastName: "Per" }) {
      ... on ErrorResult {
        errorCode
      }
    }
  }
`;
const SET_ADDRESS = gql`
  mutation {
    setOrderShippingAddress(input: { streetLine1: "1601", city: "1601", province: "16", countryCode: "DZ" }) {
      ... on ErrorResult {
        errorCode
      }
    }
  }
`;
const SHIPPING_METHODS = gql`
  query {
    eligibleShippingMethods {
      id
    }
  }
`;
const SET_SHIPPING = gql`
  mutation ($id: [ID!]!) {
    setOrderShippingMethod(shippingMethodId: $id) {
      ... on ErrorResult {
        errorCode
      }
    }
  }
`;
const ARRANGE_PAYMENT = gql`
  mutation {
    transitionOrderToState(state: "ArrangingPayment") {
      ... on ErrorResult {
        errorCode
      }
    }
  }
`;
const PAY = gql`
  mutation ($method: String!) {
    addPaymentToOrder(input: { method: $method, metadata: {} }) {
      ... on Order {
        state
      }
      ... on ErrorResult {
        errorCode
      }
    }
  }
`;

/**
 * A buyer on the Shop API who builds an order on `store`'s channel up to `ArrangingPayment` and pays with COD: the
 * error code Vendure answers, or the order state when it was accepted (ADR 0009 §12).
 */
export async function shopPaysWithCod(
  shop: SimpleGraphQLClient,
  store: StoreFixture,
  variantId: string,
): Promise<string> {
  shop.setChannelToken(store.channelToken);
  await shop.asAnonymousUser();
  await shop.query(ADD_ITEM, { variantId });
  await shop.query(SET_CUSTOMER);
  await shop.query(SET_ADDRESS);
  const { eligibleShippingMethods } = await shop.query<{ eligibleShippingMethods: { id: string }[] }>(SHIPPING_METHODS);
  await shop.query(SET_SHIPPING, { id: eligibleShippingMethods.map((method) => method.id) });
  await shop.query(ARRANGE_PAYMENT);
  const { addPaymentToOrder } = await shop.query<{ addPaymentToOrder: { errorCode?: string; state?: string } }>(PAY, {
    method: COD_PAYMENT_METHOD_CODE,
  });
  return addPaymentToOrder.errorCode ?? addPaymentToOrder.state ?? 'unknown';
}
