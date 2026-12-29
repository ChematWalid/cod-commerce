import { readRequestToken, sendForStore, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type DispatchFailure, type DispatchRequest, type DispatchStartResult, DISPATCH_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useMutation } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { useEffect, useRef, useState } from 'react';
import { carriersRequest } from '../api';
import { useBatchPolls } from '../dispatch-queries';
import { groupByAgent, outcomesOf, type SentBatch, summaryOf } from '../model/dispatch';
import { errorMessageIdOf } from '../model/errors';

type Posted = Pick<SentBatch, 'ids' | 'refused' | 'errorId'> & { readonly batchId: string | null };

interface Send {
  readonly ids: readonly string[];
  readonly choices: Readonly<Record<string, string>>;
  readonly retryUnanswered?: boolean;
  readonly locationId?: string | undefined;
  /** Orders of the dialog that are not sent, and count as not found. */
  readonly missing?: readonly string[];
}

/** The orders left out of every POST, as a request that refused them all. */
const notSent = (ids: readonly string[]): Posted => ({
  ids,
  batchId: null,
  refused: ids.map((id) => ({ codOrderId: id as DispatchFailure['codOrderId'], reason: 'notFound', detail: null })),
  errorId: null,
});

/** One POST per agent, one after the other; a POST that fails leaves the others standing. */
async function postGroups(
  scope: StoreScope | null,
  { ids, choices, retryUnanswered, locationId, missing = [] }: Send,
): Promise<Posted[]> {
  const posted: Posted[] = missing.length === 0 ? [] : [notSent(missing)];
  for (const group of groupByAgent(ids, choices)) {
    const body = {
      ids: group.ids,
      agentId: group.agentId,
      ...(retryUnanswered === true ? { retryUnanswered } : {}),
      ...(locationId === undefined ? {} : { locationId }),
    };
    try {
      const answer = await sendForStore(scope?.channelToken ?? null, readRequestToken, () =>
        carriersRequest<DispatchStartResult>(DISPATCH_ROUTES.dispatch, 'POST', body as DispatchRequest),
      );
      const { dispatchBatchId, preflightFailures } = answer;
      posted.push({ ids: group.ids, batchId: dispatchBatchId, refused: preflightFailures, errorId: null });
    } catch (error: unknown) {
      console.error('A dispatch request failed', error);
      posted.push({ ids: group.ids, batchId: null, refused: [], errorId: errorMessageIdOf(error) });
    }
  }
  return posted;
}

/** Tells how many went out, once per send, when every answer of every batch is in. */
function useDoneToast(sends: number, settled: boolean, dispatched: number, total: number): void {
  const { i18n } = useLingui();
  const told = useRef(0);
  useEffect(() => {
    if (!settled || told.current === sends) return;
    told.current = sends;
    if (dispatched > 0) toast.success(i18n._('carriers.dispatch-toast', { done: dispatched, total }));
    else toast.error(i18n._('carriers.dispatch-toast-none', { total }));
  }, [i18n, sends, settled, dispatched, total]);
}

/** What the dialog has sent and what became of it; polling ends with the dialog, which holds the only observers. */
export function useDispatch(scope: StoreScope | null) {
  const [posted, setPosted] = useState<readonly Posted[]>([]);
  const post = useMutation({
    mutationFn: (send: Send) => postGroups(scope, send),
    onSuccess: (added) => {
      setPosted((before) => [...before, ...added]);
    },
  });
  const batchIds = posted.flatMap(({ batchId }) => (batchId === null ? [] : [batchId]));
  const polls = useBatchPolls(scope, batchIds);
  const resultOf = (batchId: string | null) => (batchId === null ? undefined : polls[batchIds.indexOf(batchId)]?.data);
  const outcomes = outcomesOf(posted.map((batch) => ({ ...batch, result: resultOf(batch.batchId) })));
  const summary = summaryOf(outcomes);
  useDoneToast(
    posted.length,
    posted.length > 0 && !post.isPending && summary.pending === 0,
    summary.dispatched,
    summary.total,
  );
  const failedPolls = polls.filter((poll) => poll.isError);
  return {
    send: post.mutate,
    sending: post.isPending,
    sent: posted.length > 0,
    outcomes,
    summary,
    pollFailed: failedPolls.length > 0,
    retryPolls: (): void => {
      for (const poll of failedPolls) void poll.refetch();
    },
  };
}
