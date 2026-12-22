import type { DispatchDialogProps } from '@cod/plugin-merchant-shell/shell-api';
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
import { DISPATCH_DIALOG_TEST_ID, PARCEL_QUERY_KEY } from '../constants';
import { type DispatchOrderView, useDispatchAgents, useDispatchOrders } from '../dispatch-queries';
import { useDispatch } from '../hooks/use-dispatch';
import { DispatchChoices } from './dispatch-choices';
import { DispatchResults } from './dispatch-results';
import { LoadError, LoadingRows } from './states';

/** The orders, the agents and the agent picked for each order; the order's own carrier is picked already. */
function useChoices({ scope, orderIds }: Pick<DispatchDialogProps, 'scope' | 'orderIds'>) {
  const agents = useDispatchAgents(scope);
  const reads = useDispatchOrders(scope, orderIds);
  const [picked, setPicked] = useState<Readonly<Record<string, string>>>({});
  const orders = reads.flatMap((read) => (read.data === undefined ? [] : [read.data]));
  const choiceOf = (order: DispatchOrderView): string => {
    const own = agents.data?.find(({ id }) => id === order.carrierAccountId)?.id;
    return picked[order.id] ?? own ?? '';
  };
  const failed = [agents, ...reads].filter((read) => read.isError);
  return {
    agents: agents.data,
    orders,
    ready: agents.data !== undefined && orders.length === orderIds.length,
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

function Body({ choices, dispatch }: { readonly choices: Choices; readonly dispatch: Sending }): ReactNode {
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
        onRetryPolls={dispatch.retryPolls}
        onResend={(ids, retryUnanswered) => {
          dispatch.send({ ids, choices: choices.choices, retryUnanswered });
        }}
      />
    );
  }
  if (choices.agents.length === 0) return <p className="text-sm">{i18n._('carriers.dispatch-no-agents')}</p>;
  return (
    <DispatchChoices
      orders={choices.orders}
      agents={choices.agents}
      choiceOf={choices.choiceOf}
      onChoose={choices.choose}
    />
  );
}

interface FooterProps {
  readonly choices: Choices;
  readonly dispatch: Sending;
  readonly orderIds: readonly string[];
  readonly onClose: () => void;
}

/** Whether there is something to send yet, and whether every order has its agent. */
function readinessOf({ ready, choices, agents }: Choices, sent: boolean, orderIds: readonly string[]) {
  return {
    complete: ready && orderIds.every((id) => (choices[id] ?? '') !== ''),
    offered: !sent && (agents?.length ?? 0) > 0,
  };
}

function Footer({ choices, dispatch, orderIds, onClose }: FooterProps): ReactNode {
  const { i18n } = useLingui();
  const { complete, offered } = readinessOf(choices, dispatch.sent, orderIds);
  return (
    <DialogFooter>
      {offered && !complete && (
        <p className="text-muted-foreground text-xs">{i18n._('carriers.dispatch-choose-all')}</p>
      )}
      <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
        {i18n._(dispatch.sent ? 'carriers.dispatch-close' : 'carriers.cancel')}
      </Button>
      {offered && (
        <Button
          type="button"
          className="min-h-11"
          disabled={!complete || dispatch.sending}
          aria-busy={dispatch.sending}
          onClick={() => {
            dispatch.send({ ids: orderIds, choices: choices.choices });
          }}
        >
          {i18n._(dispatch.sending ? 'carriers.dispatch-sending' : 'carriers.dispatch-submit')}
        </Button>
      )}
    </DialogFooter>
  );
}

/** "Select delivery agent": pick each order's agent, send one batch per agent and watch the answers come in. */
export function DispatchDialog({ scope, orderIds, onClose }: DispatchDialogProps): ReactNode {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  const choices = useChoices({ scope, orderIds });
  const dispatch = useDispatch(scope);
  const close = (): void => {
    void queryClient.invalidateQueries({ queryKey: PARCEL_QUERY_KEY });
    onClose(orderIds.filter((id) => dispatch.outcomes.get(id)?.kind !== 'dispatched'));
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent data-testid={DISPATCH_DIALOG_TEST_ID} className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{i18n._('carriers.dispatch-title')}</DialogTitle>
          <DialogDescription>{i18n._('carriers.dispatch-description', { count: orderIds.length })}</DialogDescription>
        </DialogHeader>
        <Body choices={choices} dispatch={dispatch} />
        <Footer choices={choices} dispatch={dispatch} orderIds={orderIds} onClose={close} />
      </DialogContent>
    </Dialog>
  );
}
