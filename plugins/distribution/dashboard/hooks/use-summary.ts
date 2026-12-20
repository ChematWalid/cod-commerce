import { type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import type { AssignmentSummary } from '@cod/shared';
import { useQuery } from '@tanstack/react-query';
import { distributionRequest } from '../api';
import { DISTRIBUTION_QUERY_KEY, SUMMARY_PATH } from '../constants';

/**
 * The mode, counts and members' loads, within the stores where the caller may see every order. A 403 (a settings
 * writer without that permission) is an answer the page words, not a failure to retry.
 */
export function useSummary(scope: StoreScope | null) {
  return useQuery(
    storeQuery([...DISTRIBUTION_QUERY_KEY, 'summary'], scope, () =>
      distributionRequest<AssignmentSummary>(SUMMARY_PATH),
    ),
  );
}
