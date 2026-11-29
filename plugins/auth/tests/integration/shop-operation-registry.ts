import type { OperationEntry } from './operation-entry';

const SHOP = 'shop';
const TOKEN_VARIABLES = { token: 'synthetic-token' };

/** Every Shop API operation the plugin's resolvers shadow, with a call that is valid in shape and carries nothing real. */
export const SHOP_OPERATIONS: readonly OperationEntry[] = [
  { api: SHOP, operation: 'logout', access: 'public', document: 'mutation { logout { success } }', variables: {} },
  {
    api: SHOP,
    operation: 'requestPasswordReset',
    access: 'public',
    document:
      'mutation ($emailAddress: String!) { requestPasswordReset(emailAddress: $emailAddress) { ... on Success { success } } }',
    variables: { emailAddress: 'nobody@example.test' },
  },
  {
    api: SHOP,
    operation: 'updateCustomerPassword',
    access: 'owner',
    document:
      'mutation ($currentPassword: String!, $newPassword: String!) { updateCustomerPassword(currentPassword: $currentPassword, newPassword: $newPassword) { __typename } }',
    variables: { currentPassword: 'synthetic-current', newPassword: 'synthetic-next-password' },
  },
  {
    api: SHOP,
    operation: 'requestUpdateCustomerEmailAddress',
    access: 'owner',
    document:
      'mutation ($password: String!, $newEmailAddress: String!) { requestUpdateCustomerEmailAddress(password: $password, newEmailAddress: $newEmailAddress) { __typename } }',
    variables: { password: 'synthetic-current', newEmailAddress: 'nobody@example.test' },
  },
  {
    api: SHOP,
    operation: 'resetPassword',
    access: 'public',
    document:
      'mutation ($token: String!, $password: String!) { resetPassword(token: $token, password: $password) { __typename } }',
    variables: { ...TOKEN_VARIABLES, password: 'synthetic-next-password' },
  },
  {
    api: SHOP,
    operation: 'verifyCustomerAccount',
    access: 'public',
    document: 'mutation ($token: String!) { verifyCustomerAccount(token: $token) { __typename } }',
    variables: TOKEN_VARIABLES,
  },
  {
    api: SHOP,
    operation: 'updateCustomerEmailAddress',
    // Stock `@Allow(Owner)` lets a signed-out caller in as owner-only: the change token alone names the user (D3460).
    access: 'public',
    document: 'mutation ($token: String!) { updateCustomerEmailAddress(token: $token) { __typename } }',
    variables: TOKEN_VARIABLES,
  },
  {
    api: SHOP,
    operation: 'refreshCustomerVerification',
    access: 'public',
    document:
      'mutation ($emailAddress: String!) { refreshCustomerVerification(emailAddress: $emailAddress) { __typename } }',
    variables: { emailAddress: 'nobody@example.test' },
  },
  {
    api: SHOP,
    operation: 'registerCustomerAccount',
    access: 'public',
    document: 'mutation ($input: RegisterCustomerInput!) { registerCustomerAccount(input: $input) { __typename } }',
    variables: { input: { emailAddress: 'nobody@example.test', password: 'synthetic-next-password' } },
  },
];
