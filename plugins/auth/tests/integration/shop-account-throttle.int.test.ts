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
 * Calls beyond a per-minute capacity. Such a bucket refills a token a second while a burst is answered: the signed-in
 * branches load a session and hash a password per call, so a burst of capacity + 1 can take long enough to earn one
 * back. `register-ip` refills over an hour, so one call beyond is enough there.
 */
const LIMIT_MARGIN = 10;
/** Calls one customer may make in a burst, below its `current-password-account` capacity, so only the IP refuses. */
const CALLS_PER_SESSION = RATE_LIMIT_POLICIES['current-password-account'].capacity - 2;
/** Failed logins one account-and-address pair may make before the next one is refused (D29). */
const PAIR_LIMIT = RATE_LIMIT_POLICIES['login-pair'].capacity;
/** Calls one account may make to a per-account policy (`reset-account`, `current-password-account`) a minute. */
const ACCOUNT_CAPACITY = RATE_LIMIT_POLICIES['reset-account'].capacity;

const SHOP_LOGIN = `mutation ($email: String!, $password: String!) {
  login(username: $email, password: $password) { ... on CurrentUser { identifier } ... on ErrorResult { errorCode } }
}`;
const FORGOT = `mutation ($e: String!) { requestPasswordReset(emailAddress: $e) { __typename } }`;
const RESET = `mutation ($t: String!, $p: String!) { resetPassword(token: $t, password: $p) { __typename } }`;
const CHANGE_PASSWORD = `mutation ($c: String!, $n: String!) { updateCustomerPassword(currentPassword: $c, newPassword: $n) { __typename } }`;
const REQUEST_EMAIL_CHANGE = `mutation ($p: String!, $e: String!) { requestUpdateCustomerEmailAddress(password: $p, newEmailAddress: $e) { __typename } }`;
const REFRESH_VERIFICATION = `mutation ($e: String!) { refreshCustomerVerification(emailAddress: $e) { __typename } }`;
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
    document: CHANGE_PASSWORD,
    variables: () => ({ c: WRONG_PASSWORD, n: NEXT_PASSWORD }),
  },
  {
    operation: 'requestUpdateCustomerEmailAddress',
    policy: 'current-password-ip',
    signedIn: true,
    document: REQUEST_EMAIL_CHANGE,
    variables: () => ({ p: WRONG_PASSWORD, e: uniqueEmail() }),
  },
  {
    operation: 'resetPassword',
    policy: 'token-redeem-ip',
    signedIn: false,
    document: RESET,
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
    document: REFRESH_VERIFICATION,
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

/**
 * The callers of a burst from one `ip`: signed-in customers enough that none spends its own account bucket dry, or
 * one signed-out caller.
 */
async function callersFrom(branch: Branch, ip: string, times: number): Promise<Caller[]> {
  if (!branch.signedIn) {
    return [{ ip }];
  }
  const count = Math.ceil(times / CALLS_PER_SESSION);
  const callers: Caller[] = [];
  for (let index = 0; index < count; index += 1) {
    callers.push(await customerSession(ip));
  }
  return callers;
}

/** Sent at once, round-robin over `callers`; a refilled token or two is what `LIMIT_MARGIN` absorbs. */
async function burst(branch: Branch, callers: readonly Caller[], times: number): Promise<Refusal[]> {
  const call = (index: number) => shop(branch.document, branch.variables(), callers[index % callers.length] ?? {});
  return Promise.all(Array.from({ length: times }, (_, index) => call(index)));
}

const burstSize = (policy: RateLimitPolicyName): number =>
  RATE_LIMIT_POLICIES[policy].capacity + (policy === 'register-ip' ? 1 : LIMIT_MARGIN);

/** One Shop call limited per account: `send` makes one call for `account` from a fresh address. */
interface AccountBranch {
  readonly operation: string;
  readonly send: (account: Caller & { email: string }) => Promise<Refusal>;
}

const ACCOUNT_BRANCHES: readonly AccountBranch[] = [
  { operation: 'requestPasswordReset', send: (a) => shop(FORGOT, { e: a.email }, { ip: uniqueIp() }) },
  {
    operation: 'refreshCustomerVerification',
    send: (a) => shop(REFRESH_VERIFICATION, { e: a.email }, { ip: uniqueIp() }),
  },
  {
    operation: 'updateCustomerPassword',
    send: (a) => shop(CHANGE_PASSWORD, { c: WRONG_PASSWORD, n: NEXT_PASSWORD }, { ...a, ip: uniqueIp() }),
  },
  {
    operation: 'requestUpdateCustomerEmailAddress',
    send: (a) => shop(REQUEST_EMAIL_CHANGE, { p: WRONG_PASSWORD, e: uniqueEmail() }, { ...a, ip: uniqueIp() }),
  },
];

/** A customer signed in on the Shop API, with the email the per-email buckets are keyed by. */
async function account(): Promise<Caller & { email: string }> {
  const email = await customerEmail();
  const { token } = await shop(SHOP_LOGIN, { email, password: PASSWORD }, { ip: uniqueIp() });
  return { email, token: token ?? '' };
}

const resetTokenOf = async (email: string): Promise<string> => {
  const rows = await kit.sql<{ passwordResetToken: string | null }>(
    `SELECT m."passwordResetToken" FROM "authentication_method" m JOIN "user" u ON u."id" = m."userId"
     WHERE u."identifier" = $1`,
    [email],
  );
  return rows[0]?.passwordResetToken ?? '';
};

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
    const times = burstSize(branch.policy);
    const callers = await callersFrom(branch, ip, times);

    // Act
    const answers = await burst(branch, callers, times);
    const fresh = await shop(branch.document, branch.variables(), { ...callers[0], ip: uniqueIp() });

    // Assert
    const refused = answers.filter((answer) => answer.code === RATE_LIMITED_CODE);
    expect(answers.length - refused.length).toBeGreaterThanOrEqual(RATE_LIMIT_POLICIES[branch.policy].capacity);
    expect(refused[0]?.retryAfterSeconds).toBeGreaterThan(0);
    expect(Number(refused[0]?.retryAfterHeader)).toBeGreaterThan(0);
    expect(fresh.code).not.toBe(RATE_LIMITED_CODE);
  });

  it.each(ACCOUNT_BRANCHES)(
    'refuses the Shop $operation past its per-account policy from many addresses',
    async (branch) => {
      // Arrange
      const target = await account();
      const times = ACCOUNT_CAPACITY + LIMIT_MARGIN;

      // Act
      const answers = await Promise.all(Array.from({ length: times }, () => branch.send(target)));
      const other = await branch.send(await account());

      // Assert
      expect(answers.some((answer) => answer.code === RATE_LIMITED_CODE)).toBe(true);
      expect(other.code).not.toBe(RATE_LIMITED_CODE);
    },
  );

  it('a customer locked out by failed Shop logins can still reset their password and is signed in', async () => {
    // Arrange
    const email = await customerEmail();
    const ip = uniqueIp();
    await Promise.all(
      Array.from({ length: PAIR_LIMIT }, () => shop(SHOP_LOGIN, { email, password: WRONG_PASSWORD }, { ip })),
    );
    await shop(FORGOT, { e: email }, { ip: uniqueIp() });

    // Act
    const reset = await shop(RESET, { t: await resetTokenOf(email), p: NEXT_PASSWORD }, { ip });
    const login = await shop(SHOP_LOGIN, { email, password: NEXT_PASSWORD }, { ip });

    // Assert
    expect(reset.code).toBeUndefined();
    expect(reset.token).not.toBeNull();
    expect(login.token).not.toBeNull();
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
