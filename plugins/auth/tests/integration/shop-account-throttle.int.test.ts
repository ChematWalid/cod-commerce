import { RATE_LIMIT_POLICIES, RATE_LIMITED_CODE, type RateLimitPolicyName } from '@cod/plugin-rate-limit';
import gql from 'graphql-tag';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAccountFlowKit } from './account-flow-kit';
import type { Caller } from './login-test-client';
import { PASSWORD, uniqueEmail, uniqueIp } from './register-test-kit';

const WRONG_PASSWORD = 'synthetic-wrong-password';
const NEXT_PASSWORD = 'synthetic-next-password';
const TOKEN = 'synthetic-token';
/**
 * Calls beyond the capacity. The bucket refills a token a second while a burst is answered: the signed-in branches
 * load a session and hash a password per call, so a burst of capacity + 1 can take long enough to earn one back.
 */
const LIMIT_MARGIN = 10;
/** Failed logins one account-and-address pair may make before the next one is refused (D29). */
const PAIR_LIMIT = RATE_LIMIT_POLICIES['login-pair'].capacity;

const SHOP_LOGIN = `mutation ($email: String!, $password: String!) {
  login(username: $email, password: $password) { ... on CurrentUser { identifier } ... on ErrorResult { errorCode } }
}`;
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
interface Refusal {
  readonly code: string | undefined;
  readonly retryAfterSeconds: number | undefined;
  readonly retryAfterHeader: string | null;
}

interface ShopBody {
  readonly errors?: readonly {
    readonly extensions?: { readonly code?: string; readonly retryAfterSeconds?: number };
  }[];
}

/** One branch: its mutation, the policy it must spend, and whether it needs a signed-in customer. */
interface Branch {
  readonly operation: string;
  readonly policy: RateLimitPolicyName;
  readonly signedIn: boolean;
  readonly document: string;
  readonly variables: () => object;
}

const BRANCHES: readonly Branch[] = [
  {
    operation: 'updateCustomerPassword',
    policy: 'current-password-ip',
    signedIn: true,
    document: `mutation ($c: String!, $n: String!) { updateCustomerPassword(currentPassword: $c, newPassword: $n) { __typename } }`,
    variables: () => ({ c: WRONG_PASSWORD, n: NEXT_PASSWORD }),
  },
  {
    operation: 'requestUpdateCustomerEmailAddress',
    policy: 'current-password-ip',
    signedIn: true,
    document: `mutation ($p: String!, $e: String!) { requestUpdateCustomerEmailAddress(password: $p, newEmailAddress: $e) { __typename } }`,
    variables: () => ({ p: WRONG_PASSWORD, e: uniqueEmail() }),
  },
  {
    operation: 'resetPassword',
    policy: 'token-redeem-ip',
    signedIn: false,
    document: `mutation ($t: String!, $p: String!) { resetPassword(token: $t, password: $p) { __typename } }`,
    variables: () => ({ t: TOKEN, p: NEXT_PASSWORD }),
  },
  {
    operation: 'verifyCustomerAccount',
    policy: 'token-redeem-ip',
    signedIn: false,
    document: `mutation ($t: String!) { verifyCustomerAccount(token: $t) { __typename } }`,
    variables: () => ({ t: TOKEN }),
  },
  {
    operation: 'updateCustomerEmailAddress',
    policy: 'token-redeem-ip',
    signedIn: true,
    document: `mutation ($t: String!) { updateCustomerEmailAddress(token: $t) { __typename } }`,
    variables: () => ({ t: TOKEN }),
  },
  {
    operation: 'refreshCustomerVerification',
    policy: 'reset-ip',
    signedIn: false,
    document: `mutation ($e: String!) { refreshCustomerVerification(emailAddress: $e) { __typename } }`,
    variables: () => ({ e: uniqueEmail() }),
  },
  {
    operation: 'registerCustomerAccount',
    policy: 'register-ip',
    signedIn: false,
    document: `mutation ($i: RegisterCustomerInput!) { registerCustomerAccount(input: $i) { __typename } }`,
    variables: () => ({ i: { emailAddress: uniqueEmail(), password: NEXT_PASSWORD } }),
  },
];

const kit = createAccountFlowKit();
const { client } = kit;

async function shop(query: string, variables: object, caller: Caller): Promise<Refusal & { token: string | null }> {
  const response = await client.rest('/shop-api', { query, variables }, caller);
  const extensions = ((await response.json()) as ShopBody).errors?.[0]?.extensions;
  return {
    code: extensions?.code,
    retryAfterSeconds: extensions?.retryAfterSeconds,
    retryAfterHeader: response.headers.get('retry-after'),
    token: response.headers.get('vendure-auth-token'),
  };
}

/** A customer with `PASSWORD`, created by the Admin API. */
async function customerEmail(): Promise<string> {
  const email = uniqueEmail();
  await kit.adminClient.asSuperAdmin();
  await kit.adminClient.query(CREATE_CUSTOMER, {
    input: { emailAddress: email, firstName: 'Amel', lastName: 'Buyer' },
    password: PASSWORD,
  });
  return email;
}

/** A signed-in customer calling from `ip`; the login spends no bucket of the branch under test. */
async function customerSession(ip: string): Promise<Caller> {
  const { token } = await shop(SHOP_LOGIN, { email: await customerEmail(), password: PASSWORD }, { ip: uniqueIp() });
  return { token: token ?? '', ip };
}

/** All at once, so the bucket cannot refill a token while the calls are answered. */
async function burst(branch: Branch, caller: Caller, times: number): Promise<Refusal[]> {
  return Promise.all(Array.from({ length: times }, () => shop(branch.document, branch.variables(), caller)));
}

beforeAll(async () => {
  await kit.start();
});

afterAll(async () => {
  await kit.server.destroy();
});

describe('Shop API customer account branches (#149, D3421)', () => {
  it.each(BRANCHES)('refuses the Shop $operation past its policy with Retry-After', async (branch) => {
    // Arrange
    const ip = uniqueIp();
    const caller = branch.signedIn ? await customerSession(ip) : { ip };
    const times = RATE_LIMIT_POLICIES[branch.policy].capacity + LIMIT_MARGIN;

    // Act
    const answers = await burst(branch, caller, times);

    // Assert
    const refused = answers.find((answer) => answer.code === RATE_LIMITED_CODE);
    expect(refused?.retryAfterSeconds).toBeGreaterThan(0);
    expect(Number(refused?.retryAfterHeader)).toBeGreaterThan(0);
  });

  it('shop login is throttled per account and IP', async () => {
    // Arrange
    const email = await customerEmail();
    const ip = uniqueIp();
    const fail = () => shop(SHOP_LOGIN, { email, password: WRONG_PASSWORD }, { ip });
    await Promise.all(Array.from({ length: PAIR_LIMIT }, fail));

    // Act
    const locked = await shop(SHOP_LOGIN, { email, password: PASSWORD }, { ip });
    const elsewhere = await shop(SHOP_LOGIN, { email, password: PASSWORD }, { ip: uniqueIp() });

    // Assert
    expect(locked.code).toBe(RATE_LIMITED_CODE);
    expect(locked.retryAfterSeconds).toBeGreaterThan(0);
    expect(Number(locked.retryAfterHeader)).toBeGreaterThan(0);
    expect(locked.token).toBeNull();
    expect(elsewhere.token).not.toBeNull();
  });
});
