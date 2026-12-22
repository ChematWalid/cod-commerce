import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type ParcelActionBatch, type ParcelActionKind, type ParcelActionResult, TRACKING_ROUTES } from '@cod/shared';
import { useEffect, useState } from 'react';
import { mergeResults } from '../model/parcel-view';
import { useActionBatch, useRefreshTracking, useTrackingWrite } from '../queries';

/** The number the page shows of each order, to name it in the results. */
export type OrderNumbers = ReadonlyMap<string, string>;

export interface ParcelActions {
  readonly start: (kind: ParcelActionKind, numbers: OrderNumbers) => void;
  /** Null while the results are closed. */
  readonly run: {
    readonly kind: ParcelActionKind;
    readonly numbers: OrderNumbers;
    readonly results: readonly ParcelActionResult[] | undefined;
    readonly pollFailed: boolean;
    readonly retry: () => void;
  } | null;
  readonly busy: boolean;
  readonly close: () => void;
}

/** Asks the carriers for something and follows the batch until every order has its answer. */
export function useParcelActions(scope: StoreScope | null): ParcelActions {
  const [asked, setAsked] = useState<{ kind: ParcelActionKind; numbers: OrderNumbers } | null>(null);
  const write = useTrackingWrite<ParcelActionBatch>(scope);
  const batchId = write.data?.batchId ?? null;
  const poll = useActionBatch(scope, asked === null ? null : batchId);
  const results = write.data && mergeResults(write.data.results, poll.data?.results ?? []);
  const settled = results?.every(({ status }) => status !== 'open') ?? false;
  const refresh = useRefreshTracking();
  useEffect(() => {
    if (settled) refresh();
    // `refresh` is new each render: only the batch settling may run this.
  }, [settled]);
  return {
    start: (kind, numbers) => {
      setAsked({ kind, numbers });
      write.mutate(
        { path: TRACKING_ROUTES[kind], method: 'POST', body: { ids: [...numbers.keys()] } },
        // The refusal of the whole request is already a toast.
        {
          onError: () => {
            setAsked(null);
          },
        },
      );
    },
    run: asked === null ? null : { ...asked, results, pollFailed: poll.isError, retry: () => void poll.refetch() },
    busy: write.isPending,
    close: () => {
      setAsked(null);
      write.reset();
      refresh();
    },
  };
}
