import type { HeldDeviceView, HeldDiscardedView, HeldOrderView, HeldReleasedView } from '@cod/shared';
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
 * Runs a discard write, again while the server says more remain (a bulk discard is capped per request), then closes
 * its confirmation (if any) and says how many went.
 */
function useDiscard() {
  const { i18n } = useLingui();
  const write = useSpamWrite<HeldDiscardedView>();
  const run = (request: SpamWrite, close: () => void = () => undefined, before = 0): void => {
    write.mutate(request, {
      onSuccess: (answer) => {
        const count = before + answer.discarded;
        if (answer.more === true && answer.discarded > 0) {
          run(request, close, count);
          return;
        }
        close();
        toast.success(i18n._('spam.toast-discarded', { count }));
      },
    });
  };
  return { run, isPending: write.isPending };
}

/**
 * The review actions of the held screen: Not spam (the toast names the new order), Discard, Discard all of the view
 * and Discard N and block device, the last two after a confirmation. A refusal shows as a toast (`useSpamWrite`).
 */
export function useHeldActions(state: HeldListState) {
  const { i18n } = useLingui();
  const release = useSpamWrite<HeldReleasedView>();
  const discard = useDiscard();
  const [confirmingAll, setConfirmingAll] = useState(false);
  const [blocking, setBlocking] = useState<HeldDeviceView | null>(null);
  const released = (answer: HeldReleasedView): void => {
    toast.success(i18n._('spam.toast-released', { number: ltrIsolate(answer.orderNumber) }));
  };
  return {
    busy: release.isPending || discard.isPending,
    confirmingAll,
    setConfirmingAll,
    blocking,
    setBlocking,
    release: (order: HeldOrderView): void => {
      release.mutate({ path: holdPathOf(order, 'release'), method: 'POST' }, { onSuccess: released });
    },
    discard: (order: HeldOrderView): void => {
      discard.run({ path: holdPathOf(order, 'discard'), method: 'POST' });
    },
    discardAll: (): void => {
      discard.run({ path: '/spam/held/discard', method: 'POST', body: heldFilterOf(state) }, () => {
        setConfirmingAll(false);
      });
    },
    discardAndBlock: (view: HeldDeviceView): void => {
      const body = { deviceKey: view.deviceKey };
      discard.run({ path: '/spam/held/discard-and-block', method: 'POST', body }, () => {
        setBlocking(null);
      });
    },
  };
}
