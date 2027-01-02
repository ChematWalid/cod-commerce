import { type DispatchDialogProps, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import type { DispatchOrderView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { DISPATCH_DIALOG_TEST_ID, PARCEL_QUERY_KEY, SETTLE_DOUBT_KEY } from '../constants';
import { useDispatchAgents, useDispatchOrders } from '../dispatch-queries';
import { useDispatch } from '../hooks/use-dispatch';
import { useOrigin } from '../hooks/use-origin';
import { DispatchChoices, MissingOrders } from './dispatch-choices';
import { DispatchResults } from './dispatch-results';
import { OriginChoice } from './origin-choice';
import { LoadError, LoadingRows } from './states';

/** The orders, the agents and the agent picked for each order; the order's own carrier is picked already. */
function useChoices({ scope, orderIds }: Pick<DispatchDialogProps, 'scope' | 'orderIds'>) {
  const agents = useDispatchAgents(scope);
  const reads = useDispatchOrders(scope, orderIds);
  const [picked, setPicked] = useState<Readonly<Record<string, string>>>({});
  const orders = reads.data ?? [];
  const missing = reads.data === undefined ? [] : orderIds.filter((id) => orders.every((order) => order.id !== id));
  const choiceOf = (order: DispatchOrderView): string => {
    const own = agents.data?.find(({ id }) => id === order.carrierAccountId)?.id;
    return picked[order.id] ?? own ?? '';
  };
  const origin = useOrigin(orders);
  const failed = [agents, reads].filter((read) => read.isError);
  return {
    agents: agents.data,
    orders,
    origin,
    missing,
    ready: agents.data !== undefined && reads.data !== undefined,
    error: failed[0]?.error,
    retry: (): void => {
      for (const read of failed) void read.refetch();
    },
    choiceOf,
    choose: (orderId: string, agentId: string): void => {
      setPicked((before) => ({ ...before, [orderId]: agentId }));
    },
    choices: Object.fromEntries(orders.map((order) => [order.id, choiceOf(order)])),
  };
}

type Choices = ReturnType<typeof useChoices>;
type Sending = ReturnType<typeof useDispatch>;

interface BodyProps {
  readonly canAcceptRisk: boolean;
  readonly choices: Choices;
  readonly dispatch: Sending;
  readonly numbers: DispatchDialogProps['numbers'];
}

function Body({ canAcceptRisk, choices, dispatch, numbers }: BodyProps): ReactNode {
  const { i18n } = useLingui();
  if (choices.error !== undefined && !dispatch.sent) {
    return <LoadError error={choices.error} onRetry={choices.retry} />;
  }
  if (!choices.ready || choices.agents === undefined) return <LoadingRows />;
  if (dispatch.sent) {
    return (
      <DispatchResults
        {...dispatch}
        orders={choices.orders}
        missing={choices.missing}
        numbers={numbers}
        canAcceptRisk={canAcceptRisk}
        onRetryPolls={dispatch.retryPolls}
        onResend={(ids, retryUnanswered) => {
          dispatch.send({ ids, choices: choices.choices, retryUnanswered, locationId: choices.origin.locationId });
        }}
      />
    );
  }
  if (choices.agents.length === 0 && choices.orders.length > 0)
    return <p className="text-sm">{i18n._('carriers.dispatch-no-agents')}</p>;
  return (
    <>
      <MissingOrders ids={choices.missing} numbers={numbers} />
      <OriginChoice
        origins={choices.origin.origins}
        value={choices.origin.shownId ?? ''}
        onChoose={choices.origin.choose}
      />
      <DispatchChoices
        orders={choices.orders}
        agents={choices.agents}
        choiceOf={choices.choiceOf}
        onChoose={choices.choose}
      />
    </>
  );
}

interface FooterProps {
  readonly choices: Choices;
  readonly dispatch: Sending;
  readonly onClose: () => void;
}

/** Whether there is something to send yet, and whether every order has its agent. */
function readinessOf({ ready, choices, agents, orders }: Choices, sent: boolean) {
  return {
    complete: ready && orders.every(({ id }) => (choices[id] ?? '') !== ''),
    offered: !sent && orders.length > 0 && (agents?.length ?? 0) > 0,
  };
}

function Footer({ choices, dispatch, onClose }: FooterProps): ReactNode {
  const { i18n } = useLingui();
  const { complete, offered } = readinessOf(choices, dispatch.sent);
  return (
    <DialogFooter>
      {offered && !complete && (
        <p className="text-muted-foreground text-xs">{i18n._('carriers.dispatch-choose-all')}</p>
      )}
      <Button type="button" variant="outline" className="min-h-11" disabled={dispatch.sending} onClick={onClose}>
        {i18n._(dispatch.sent ? 'carriers.dispatch-close' : 'carriers.cancel')}
      </Button>
      {offered && (
        <Button
          type="button"
          className="min-h-11"
          disabled={!complete || dispatch.sending}
          aria-busy={dispatch.sending}
          onClick={() => {
            const { orders, missing, choices: chosen, origin } = choices;
            const { locationId } = origin;
            dispatch.send({ ids: orders.map(({ id }) => id), choices: chosen, missing, locationId });
          }}
        >
          {i18n._(dispatch.sending ? 'carriers.dispatch-sending' : 'carriers.dispatch-submit')}
        </Button>
      )}
    </DialogFooter>
  );
}

/**
 * Every order went out, so the button that opened the dialog goes away with them: focus moves to the page rather than
 * being dropped. After a frame, since the closing dialog first hands focus back to that button.
 */
function focusPage(): void {
  requestAnimationFrame(() => {
    const page = document.querySelector('main');
    page?.setAttribute('tabindex', '-1');
    page?.focus();
  });
}

/** How far the dispatch is. Always mounted, so that screen readers are told when its words change. */
function Progress({ sent, summary }: Pick<Sending, 'sent' | 'summary'>): ReactNode {
  const { i18n } = useLingui();
  const { dispatched: done, total, pending } = summary;
  return (
    <p role="status" className={sent ? 'text-sm font-medium' : 'sr-only'}>
      {sent ? i18n._('carriers.dispatch-progress', { done, total, pending }) : ''}
    </p>
  );
}

/** "Select delivery agent": pick each order's agent, send one batch per agent and watch the answers come in. */
export function DispatchDialog({ scope, orderIds, numbers, onClose }: DispatchDialogProps): ReactNode {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  const choices = useChoices({ scope, orderIds });
  const dispatch = useDispatch(scope);
  const canAcceptRisk = useHeldPermissions(scope).has(SETTLE_DOUBT_KEY);
  // Closing cannot stop a request already on its way, so while they go out the dialog stays (Escape and X too).
  const close = (): void => {
    if (dispatch.sending) return;
    void queryClient.invalidateQueries({ queryKey: PARCEL_QUERY_KEY });
    const left = orderIds.filter((id) => dispatch.outcomes.get(id)?.kind !== 'dispatched');
    onClose(left);
    if (left.length === 0) focusPage();
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        showCloseButton={!dispatch.sending}
        data-testid={DISPATCH_DIALOG_TEST_ID}
        className="max-h-[90dvh] overflow-y-auto sm:max-w-xl"
      >
        <DialogHeader>
          <DialogTitle>{i18n._('carriers.dispatch-title')}</DialogTitle>
          <DialogDescription>{i18n._('carriers.dispatch-description', { count: orderIds.length })}</DialogDescription>
        </DialogHeader>
        <Progress sent={dispatch.sent} summary={dispatch.summary} />
        <Body canAcceptRisk={canAcceptRisk} choices={choices} dispatch={dispatch} numbers={numbers} />
        <Footer choices={choices} dispatch={dispatch} onClose={close} />
      </DialogContent>
    </Dialog>
  );
}
