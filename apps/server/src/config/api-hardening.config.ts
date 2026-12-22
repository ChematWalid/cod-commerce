import type { VendureConfig } from '@vendure/core';
import { HardenPlugin } from '@vendure/harden-plugin';
import { isDeployed } from './deployed-env';
import type { AppEnv } from './env';
import { PrivateRequestBodyPlugin } from './private-request-body.plugin';

/**
 * The Shop API query cost at which the api rejects a query: twice the heaviest real document, a 48-product list page
 * (323, measured in `query-complexity.test.ts`, #208), rounded up. Nested pages score far above it (173 080).
 * `HardenPlugin` skips the Admin API (`isAdminApi`): merchant queries need a session and only Vendure's
 * `adminListQueryLimit` bounds them; a depth and `take` guard there is a follow-up issue.
 */
export const HARDEN_MAX_QUERY_COMPLEXITY = 650;

/**
 * The api's request hardening: no request body in a parse error, and the GraphQL limits. Neither declares an entity, so
 * leaving them out elsewhere keeps the schema equal.
 */
export const apiHardeningPlugins = (env: AppEnv): NonNullable<VendureConfig['plugins']> => [
  PrivateRequestBodyPlugin,
  HardenPlugin.init({
    maxQueryComplexity: HARDEN_MAX_QUERY_COMPLEXITY,
    apiMode: isDeployed(env) ? 'prod' : 'dev',
  }),
];
