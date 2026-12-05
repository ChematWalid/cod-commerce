import type { HeldDiscardedView, HeldOrderView, HeldReleasedView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { useState } from 'react';
import { spamRequest } from '../api';
import { SPAM_QUERY_KEY } from '../constants';
import { errorMessageIdOf } from '../model/errors';
import { type BulkOutcome, runBulk } from '../model/held-bulk';
import { heldFilterOf, type HeldListState } from '../model/held-list-state';
import { type SpamWrite, useSpamSummary, useSpamWrite } from '../queries';

/** Keeps an order number (a hash sign and eight digits) in reading order inside Arabic text: a left-to-right isolate. */
const ltrIsolate = (text: string): string => `⁦${text}⁩`;

const holdPathOf = (order: HeldOrderView, action: 'release' | 'discard'): string =>
  `/spam/held/${encodeURIComponent(order.id)}/${action}`;

/** A Discard and block device confirmation: its devices, and whether they come from ticked rows. */
export interface Blocking {
  readonly deviceKeys: readonly string[];
  readonly ticked: boolean;
}

/**
 * Sends a discard again while the server says more remain (a bulk discard is capped per request); answers how many
 * went. A direct request: the bulk run refetches the lists once at its end, not per round.
 */
async function discardWhileMore({ path, method, body }: SpamWrite): Promise<number> {
  let count = 0;
  for (;;) {
    const answer = await spamRequest<HeldDiscardedView>(path, method, body);
    count += answer.discarded;
    if (answer.more !== true || answer.discarded === 0) return count;
  }
}

const releaseOne = (order: HeldOrderView): Promise<number> =>
  spamRequest<HeldReleasedView>(holdPathOf(order, 'release'), 'POST').then(() => 1);

const discardOne = (order: HeldOrderView): Promise<number> =>
  discardWhileMore({ path: holdPathOf(order, 'discard'), method: 'POST' });

const blockOne = (deviceKey: string): Promise<number> =>
  discardWhileMore({ path: '/spam/held/discard-and-block', method: 'POST', body: { deviceKey } });

/** Runs bulk actions: the rows wait, the lists refetch once at the end, and the toasts say how far each got. */
function useBulk() {
  const { i18n } = useLingui();
  const client = useQueryClient();
  const [running, setRunning] = useState(false);
  const report = <Item>(outcome: BulkOutcome<Item>, succeeded: (count: number) => void): void => {
    if (outcome.refusal !== undefined) toast.error(i18n._(errorMessageIdOf(outcome.refusal)));
    if (outcome.done === outcome.total) succeeded(outcome.count);
    else if (outcome.total > 1) {
      toast.warning(i18n._('spam.toast-bulk-partial', { done: outcome.done, total: outcome.total }));
    }
  };
  /** Answers the items that failed (not the ones already gone), so their ticks can stay. */
  const run = async <Item>(
    items: readonly Item[],
    step: (item: Item) => Promise<number>,
    succeeded: (count: number) => void,
  ): Promise<readonly Item[]> => {
    setRunning(true);
    try {
      const outcome = await runBulk(items, step, () => void client.invalidateQueries({ queryKey: SPAM_QUERY_KEY }));
      report(outcome, succeeded);
      return outcome.failed;
    } finally {
      setRunning(false);
    }
  };
  return { run, running };
}

/** The toast of discarded holds; none when nothing went. */
function useDiscardedToast(): (count: number) => void {
  const { i18n } = useLingui();
  return (count) => {
    if (count > 0) toast.success(i18n._('spam.toast-discarded', { count }));
  };
}

/** Not spam (the toast names the new order) and Discard on one row; a refusal shows as a toast (`useSpamWrite`). */
function useRowActions() {
  const { i18n } = useLingui();
  const release = useSpamWrite<HeldReleasedView>();
  const discard = useSpamWrite<HeldDiscardedView>();
  const discarded = useDiscardedToast();
  return {
    pending: release.isPending || discard.isPending,
    release: (order: HeldOrderView): void => {
      const request = { path: holdPathOf(order, 'release'), method: 'POST' } as const;
      release.mutate(request, {
        onSuccess: (answer) => {
          toast.success(i18n._('spam.toast-released', { number: ltrIsolate(answer.orderNumber) }));
        },
      });
    },
    discard: (order: HeldOrderView): void => {
      discard.mutate(
        { path: holdPathOf(order, 'discard'), method: 'POST' },
        {
          onSuccess: (answer) => {
            discarded(answer.discarded);
          },
        },
      );
    },
  };
}

/**
 * The review actions of the held screen: the row actions, their bulk forms over the ticked rows, Discard all of the
 * view and Discard and block device, the last two after a confirmation. A bulk form skips holds another reviewer
 * already handled and carries on past a refusal; a refusal shows as a toast.
 */
export function useHeldActions(state: HeldListState) {
  const { i18n } = useLingui();
  const { pending, ...row } = useRowActions();
  const bulk = useBulk();
  const discarded = useDiscardedToast();
  const [confirmingAll, setConfirmingAll] = useState(false);
  const [blocking, setBlocking] = useState<Blocking | null>(null);
  return {
    ...row,
    busy: bulk.running || pending,
    /** Blocking a device is business-wide: only a caller managing every store may (the server checks it again). */
    canBlock: useSpamSummary().data?.canBlock === true,
    confirmingAll,
    setConfirmingAll,
    blocking,
    setBlocking,
    releaseMany: (orders: readonly HeldOrderView[]): Promise<readonly HeldOrderView[]> =>
      bulk.run(orders, releaseOne, (count) => {
        if (count > 0) toast.success(i18n._('spam.toast-released-many', { count }));
      }),
    discardMany: (orders: readonly HeldOrderView[]): Promise<readonly HeldOrderView[]> =>
      bulk.run(orders, discardOne, discarded),
    discardAll: (): void => {
      const request: SpamWrite = { path: '/spam/held/discard', method: 'POST', body: heldFilterOf(state) };
      void bulk.run([request], discardWhileMore, discarded).then((failed) => {
        if (failed.length === 0) setConfirmingAll(false);
      });
    },
    blockDevices: (deviceKeys: readonly string[]): Promise<void> =>
      bulk.run(deviceKeys, blockOne, discarded).then(() => {
        setBlocking(null);
      }),
  };
}

/** What the held screen can do to its rows. */
export type HeldActions = ReturnType<typeof useHeldActions>;
