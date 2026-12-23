import { type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import type { ExportJobStatus } from '@cod/shared';
import { useQuery } from '@tanstack/react-query';
import { trackingRequest } from '../api';
import { POLL_MS, QUICK_POLL_MS, QUICK_POLLS, TRACKING_QUERY_KEY } from '../constants';
import { useTrackingWrite } from '../queries';

interface JobView {
  readonly id: string;
  readonly status: ExportJobStatus;
}

const isPending = (view: JobView | undefined): boolean => view?.status === 'queued' || view?.status === 'running';

/**
 * A file the server makes: starts it, and asks about it until it is done or failed. The first asks come quickly, as a
 * small file takes no time. A poll that keeps failing stops until `retry`.
 */
export function usePolledJob<T extends JobView>(
  scope: StoreScope | null,
  key: string,
  statusPathOf: (id: string) => string,
) {
  const start = useTrackingWrite<T>(scope);
  const id = start.data?.id;
  const polled = useQuery({
    ...storeQuery([...TRACKING_QUERY_KEY, key], scope, () => trackingRequest<T>(statusPathOf(id ?? '')), { id }),
    // Another file's answer must not stand in for this one's.
    placeholderData: undefined,
    enabled: isPending(start.data),
    refetchInterval: ({ state }) => {
      if (state.status === 'error' || (state.data !== undefined && !isPending(state.data))) return false;
      return state.dataUpdateCount < QUICK_POLLS ? QUICK_POLL_MS : POLL_MS;
    },
  });
  const current: T | undefined = polled.data ?? start.data;
  return {
    current,
    start: start.mutate,
    startError: start.error,
    working: start.isPending || (isPending(current) && !polled.isError),
    pollFailed: polled.isError,
    retry: () => void polled.refetch(),
  };
}
