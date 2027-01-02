import { type DispatchOrderView, isolateName, type UnitsAtLocation } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { type DispatchOutcome, unansweredIdsOf } from '../model/dispatch';
import { REASON_MESSAGE_IDS } from '../model/dispatch-messages';
import { MissingOrders, OrderTitle } from './dispatch-choices';

function UnitsElsewhere({ unitsAt }: { readonly unitsAt: readonly UnitsAtLocation[] }): ReactNode {
  const { i18n } = useLingui();
  if (unitsAt.length === 0) return null;
  return (
    <ul className="text-muted-foreground text-sm">
      {unitsAt.map(({ item, location, quantity }, index) => (
        <li key={index}>
          {i18n._('carriers.dispatch-units-at', {
            name: isolateName(item ?? '—'),
            location: isolateName(location),
            quantity,
          })}
        </li>
      ))}
    </ul>
  );
}

function OutcomeText({ outcome }: { readonly outcome: DispatchOutcome }): ReactNode {
  const { i18n } = useLingui();
  if (outcome.kind === 'refused') {
    return (
      <>
        <p className="text-destructive text-sm">{i18n._(REASON_MESSAGE_IDS[outcome.reason])}</p>
        <UnitsElsewhere unitsAt={outcome.unitsAt ?? []} />
      </>
    );
  }
  if (outcome.kind === 'unsent') return <p className="text-destructive text-sm">{i18n._(outcome.errorId)}</p>;
  const id = outcome.kind === 'dispatched' ? 'carriers.dispatch-done' : 'carriers.dispatch-pending';
  return <p className="text-muted-foreground text-sm">{i18n._(id)}</p>;
}

interface RecoveryProps {
  readonly action: string;
  readonly pending: boolean;
  readonly onAction: () => void;
}

function Attention({ message, children }: { readonly message: string; readonly children: ReactNode }): ReactNode {
  return (
    <div role="alert" className="bg-muted grid justify-items-start gap-2 rounded-md border p-3 text-sm">
      <p>{message}</p>
      {children}
    </div>
  );
}

function Recovery({ message, action, pending, onAction }: RecoveryProps & { readonly message: string }): ReactNode {
  return (
    <Attention message={message}>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 h-auto whitespace-normal"
        disabled={pending}
        onClick={onAction}
      >
        {action}
      </Button>
    </Attention>
  );
}

interface DispatchResultsProps {
  readonly orders: readonly DispatchOrderView[];
  /** The orders the read left out: never sent. */
  readonly missing: readonly string[];
  readonly numbers: Readonly<Record<string, string | null>>;
  readonly outcomes: ReadonlyMap<string, DispatchOutcome>;
  readonly sending: boolean;
  readonly pollFailed: boolean;
  readonly onRetryPolls: () => void;
  readonly canAcceptRisk: boolean;
  readonly onResend: (ids: readonly string[], retryUnanswered: boolean) => void;
}

function Unanswered({
  ids,
  canAcceptRisk,
  sending,
  onResend,
}: Pick<DispatchResultsProps, 'canAcceptRisk' | 'sending' | 'onResend'> & {
  readonly ids: readonly string[];
}): ReactNode {
  const { i18n } = useLingui();
  const message = i18n._('carriers.dispatch-unanswered', { count: ids.length });
  if (!canAcceptRisk) {
    return (
      <Attention message={message}>
        <p>{i18n._('carriers.dispatch-resend-needs-permission')}</p>
      </Attention>
    );
  }
  return (
    <Recovery
      message={message}
      action={i18n._('carriers.dispatch-resend')}
      pending={sending}
      onAction={() => {
        onResend(ids, true);
      }}
    />
  );
}

function Recoveries({ outcomes, sending, pollFailed, onRetryPolls, ...props }: DispatchResultsProps): ReactNode {
  const { i18n } = useLingui();
  const unanswered = unansweredIdsOf(outcomes);
  const unsent = [...outcomes].flatMap(([id, outcome]) => (outcome.kind === 'unsent' ? [id] : []));
  return (
    <>
      {pollFailed && (
        <Recovery
          message={i18n._('carriers.dispatch-poll-failed')}
          action={i18n._('carriers.retry')}
          pending={false}
          onAction={onRetryPolls}
        />
      )}
      {unsent.length > 0 && (
        <Recovery
          message={i18n._('carriers.error-generic')}
          action={i18n._('carriers.dispatch-unsent-retry')}
          pending={sending}
          onAction={() => {
            props.onResend(unsent, false);
          }}
        />
      )}
      {unanswered.length > 0 && <Unanswered ids={unanswered} sending={sending} {...props} />}
    </>
  );
}

/** What became of each order, and what can still be done about the refused ones. */
export function DispatchResults(props: DispatchResultsProps): ReactNode {
  return (
    <>
      <Recoveries {...props} />
      <MissingOrders ids={props.missing} numbers={props.numbers} />
      <ul className="grid gap-2">
        {props.orders.map((order) => (
          <li key={order.id} data-order={order.id} className="grid gap-1 rounded-lg border p-3">
            <OrderTitle order={order} />
            <OutcomeText outcome={props.outcomes.get(order.id) ?? { kind: 'pending' }} />
          </li>
        ))}
      </ul>
    </>
  );
}
