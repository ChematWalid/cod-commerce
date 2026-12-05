import type { HeldDiscardedView, HeldOrderView, HeldReleasedView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { toast } from '@vendure/dashboard';
import { useState } from 'react';
import { heldFilterOf, type HeldListState } from '../model/held-list-state';
import { type SpamWrite, useSpamWrite } from '../queries';

/** Keeps an order number (a hash sign and eight digits) in reading order inside Arabic text: a left-to-right isolate. */
const ltrIsolate = (text: string): string => `⁦${text}⁩`;

const holdPathOf = (order: HeldOrderView, action: 'release' | 'discard'): string =>
  `/spam/held/${encodeURIComponent(order.id)}/${action}`;

/**
 * Runs `step` for each item in turn, adding up the holds each went through, and stops at the first refusal (a null or
 * a rejection; `useSpamWrite` already toasted it).
 */
async function inTurn<Item>(items: readonly Item[], step: (item: Item) => Promise<number | null>): Promise<number> {
  let total = 0;
  for (const item of items) {
    const count = await step(item).catch(() => null);
    if (count === null) break;
    total += count;
  }
  return total;
}

/**
 * Runs a discard write, again while the server says more remain (a bulk discard is capped per request). Answers how
 * many went, or null once the server refused (the toast says why).
 */
function useDiscard() {
  const write = useSpamWrite<HeldDiscardedView>();
  const run = async (request: SpamWrite): Promise<number | null> => {
    let count = 0;
    for (;;) {
      const answer = await write.mutateAsync(request).catch(() => null);
      if (answer === null) return null;
      count += answer.discarded;
      if (answer.more !== true || answer.discarded === 0) return count;
    }
  };
  return { run, isPending: write.isPending };
}

/**
 * The review actions of the held screen: Not spam (the toast names the new order), Discard, their bulk forms over the
 * ticked rows, Discard all of the view and Discard and block device, the last two after a confirmation. A refusal
 * shows as a toast (`useSpamWrite`).
 */
export function useHeldActions(state: HeldListState) {
  const { i18n } = useLingui();
  const release = useSpamWrite<HeldReleasedView>();
  const discard = useDiscard();
  const [running, setRunning] = useState(false);
  const [confirmingAll, setConfirmingAll] = useState(false);
  const [blocking, setBlocking] = useState<readonly string[] | null>(null);
  const discarded = (count: number | null): void => {
    if (count !== null && count > 0) toast.success(i18n._('spam.toast-discarded', { count }));
  };
  /** One bulk action: the rows wait while it runs. */
  const bulk = async (work: () => Promise<void>): Promise<void> => {
    setRunning(true);
    try {
      await work();
    } finally {
      setRunning(false);
    }
  };
  return {
    busy: running || release.isPending || discard.isPending,
    confirmingAll,
    setConfirmingAll,
    blocking,
    setBlocking,
    release: (order: HeldOrderView): void => {
      const request = { path: holdPathOf(order, 'release'), method: 'POST' } as const;
      release.mutate(request, {
        onSuccess: (answer) => {
          toast.success(i18n._('spam.toast-released', { number: ltrIsolate(answer.orderNumber) }));
        },
      });
    },
    discard: (order: HeldOrderView): void => {
      void discard.run({ path: holdPathOf(order, 'discard'), method: 'POST' }).then(discarded);
    },
    releaseMany: (orders: readonly HeldOrderView[]): Promise<void> =>
      bulk(async () => {
        const placed = await inTurn(orders, (order) =>
          release.mutateAsync({ path: holdPathOf(order, 'release'), method: 'POST' }).then(() => 1),
        );
        if (placed > 0) toast.success(i18n._('spam.toast-released-many', { count: placed }));
      }),
    discardMany: (orders: readonly HeldOrderView[]): Promise<void> =>
      bulk(async () => {
        const gone = await inTurn(orders, (order) =>
          discard.run({ path: holdPathOf(order, 'discard'), method: 'POST' }),
        );
        discarded(gone);
      }),
    discardAll: (): void => {
      const request = { path: '/spam/held/discard', method: 'POST', body: heldFilterOf(state) } as const;
      void discard.run(request).then((count) => {
        discarded(count);
        if (count !== null) setConfirmingAll(false);
      });
    },
    blockDevices: (deviceKeys: readonly string[]): Promise<void> =>
      bulk(async () => {
        const request = (deviceKey: string): SpamWrite => ({
          path: '/spam/held/discard-and-block',
          method: 'POST',
          body: { deviceKey },
        });
        const gone = await inTurn(deviceKeys, (deviceKey) => discard.run(request(deviceKey)));
        discarded(gone);
        setBlocking(null);
      }),
  };
}

/** What the held screen can do to its rows. */
export type HeldActions = ReturnType<typeof useHeldActions>;
