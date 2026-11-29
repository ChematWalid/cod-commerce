import { RATE_LIMIT_POLICIES } from '@cod/plugin-rate-limit';
import gql from 'graphql-tag';
import { type AccountFlowKit, createAccountFlowKit } from './account-flow-kit';
import type { Caller } from './login-test-client';
import { PASSWORD, uniqueEmail } from './register-test-kit';

export const WRONG_PASSWORD = 'synthetic-wrong-password';
export const NEXT_PASSWORD = 'synthetic-next-password';
/** Failed logins one account-and-address pair may make before the next one is refused (D29). */
export const PAIR_LIMIT = RATE_LIMIT_POLICIES['login-pair'].capacity;

export const SHOP_LOGIN = `mutation ($email: String!, $password: String!) {
  login(username: $email, password: $password) { ... on CurrentUser { identifier } ... on ErrorResult { errorCode } }
}`;
export const FORGOT = `mutation ($e: String!) { requestPasswordReset(emailAddress: $e) { __typename } }`;
export const RESET = `mutation ($t: String!, $p: String!) { resetPassword(token: $t, password: $p) { __typename } }`;
const CREATE_CUSTOMER = gql`
  mutation ($input: CreateCustomerInput!, $password: String!) {
    createCustomer(input: $input, password: $password) {
      ... on Customer {
        id
      }
    }
  }
`;

/** What one Shop API answer says about the limit. */
export interface Refusal {
  readonly code: string | undefined;
  readonly retryAfterSeconds: number | undefined;
  readonly retryAfterHeader: string | null;
}

/** A Shop answer: the limit's view of it, and the session token it set, if any. */
export type ShopAnswer = Refusal & { readonly token: string | null };

interface ShopBody {
  readonly errors?: readonly {
    readonly extensions?: { readonly code?: string; readonly retryAfterSeconds?: number };
  }[];
}

/** What the Shop throttle test files share. */
export interface ShopThrottleKit {
  readonly kit: AccountFlowKit;
  readonly shop: (query: string, variables: object, caller: Caller) => Promise<ShopAnswer>;
  /** A customer with `PASSWORD`, created by the Admin API. */
  readonly customerEmail: () => Promise<string>;
  /** The stock reset token stored for `email`, or `''`. */
  readonly resetTokenOf: (email: string) => Promise<string>;
  /** Overwrites the stored reset token of `email`. */
  readonly storeResetToken: (email: string, token: string) => Promise<void>;
}

const TOKEN_OF_USER = `FROM "authentication_method" m JOIN "user" u ON u."id" = m."userId" WHERE u."identifier" = $1`;

/** Builds the {@link ShopThrottleKit} of a test file. */
export function createShopThrottleKit(): ShopThrottleKit {
  const kit = createAccountFlowKit();

  async function shop(query: string, variables: object, caller: Caller): Promise<ShopAnswer> {
    const response = await kit.client.rest('/shop-api', { query, variables }, caller);
    const extensions = ((await response.json()) as ShopBody).errors?.[0]?.extensions;
    return {
      code: extensions?.code,
      retryAfterSeconds: extensions?.retryAfterSeconds,
      retryAfterHeader: response.headers.get('retry-after'),
      token: response.headers.get('vendure-auth-token'),
    };
  }

  async function customerEmail(): Promise<string> {
    const email = uniqueEmail();
    await kit.adminClient.asSuperAdmin();
    await kit.adminClient.query(CREATE_CUSTOMER, {
      input: { emailAddress: email, firstName: 'Amel', lastName: 'Buyer' },
      password: PASSWORD,
    });
    return email;
  }

  async function resetTokenOf(email: string): Promise<string> {
    const rows = await kit.sql<{ passwordResetToken: string | null }>(
      `SELECT m."passwordResetToken" ${TOKEN_OF_USER}`,
      [email],
    );
    return rows[0]?.passwordResetToken ?? '';
  }

  async function storeResetToken(email: string, token: string): Promise<void> {
    await kit.sql(
      `UPDATE "authentication_method" SET "passwordResetToken" = $2 WHERE "id" IN (SELECT m."id" ${TOKEN_OF_USER})`,
      [email, token],
    );
  }

  return { kit, shop, customerEmail, resetTokenOf, storeResetToken };
}
