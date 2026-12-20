import { LtrRun, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Badge, Button } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { AssignDialog } from '../../components/assign-dialog';
import { useAssignRuleName } from '../../hooks/use-assign-members';
import type { OrderDetailDto } from '../dto';
import { formatDateTimeLtr } from '../model/format';
import {
  type AssignmentPanelView,
  type HistoryEntry,
  type PersonRef,
  type ReasonText,
  assignmentPanelOf,
} from '../model/assignment';
import { Arrow, Count, Fact } from './atoms';

/** A person's name set apart from the sentence around it, or "Nobody" / "A team member" when there is none to show. */
function Person({ person }: { readonly person: PersonRef }): ReactNode {
  const { i18n } = useLingui();
  if (person === null) return <span className="text-muted-foreground">{i18n._('order-ops.detail-unassigned')}</span>;
  return <bdi>{person.name ?? i18n._('order-ops.assignment-someone')}</bdi>;
}

/** "Automatically: evenly" or "Manually by Amina": the reason's words and, for a person's doing, the person. */
function Reason({ reason }: { readonly reason: ReasonText }): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      {i18n._(reason.messageId)}
      {reason.byActor && (
        <>
          {' '}
          <bdi>{reason.actor ?? i18n._('order-ops.assignment-someone')}</bdi>
        </>
      )}
    </>
  );
}

/** One past change: when, who to whom, how and why. */
function HistoryRow({ entry }: { readonly entry: HistoryEntry }): ReactNode {
  const { i18n } = useLingui();
  return (
    <li className="grid gap-0.5 py-2 text-sm">
      <time dateTime={entry.at} className="text-muted-foreground text-xs">
        <LtrRun>{formatDateTimeLtr(entry.at, i18n.locale)}</LtrRun>
      </time>
      <span className="flex flex-wrap items-center gap-1.5">
        <Person person={entry.from} />
        <Arrow />
        <Person person={entry.to} />
      </span>
      <span className="flex flex-wrap items-center gap-2 text-xs">
        <Badge variant="outline">{i18n._(entry.howId)}</Badge>
        <span className="text-muted-foreground">
          <Reason reason={entry.reason} />
        </span>
      </span>
    </li>
  );
}

/** The latest changes, newest first. */
function History({ history }: { readonly history: readonly HistoryEntry[] }): ReactNode {
  const { i18n } = useLingui();
  const titleId = useId();
  if (history.length === 0) return null;
  return (
    <section aria-labelledby={titleId} className="grid gap-1">
      <h4 id={titleId} className="text-sm font-medium">
        {i18n._('order-ops.assignment-history')}
      </h4>
      <ol className="divide-y">
        {history.map((entry) => (
          <HistoryRow key={entry.key} entry={entry} />
        ))}
      </ol>
    </section>
  );
}

/** The assignee, how they got it (and the exception rule's name when one did), and the hand-overs so far. */
function Facts({
  view,
  ruleName,
}: {
  readonly view: AssignmentPanelView;
  readonly ruleName: string | undefined;
}): ReactNode {
  return (
    <dl className="grid gap-3">
      <Fact labelId="order-ops.detail-assignee">
        <Person person={view.assignee} />
      </Fact>
      {view.headline !== null && (
        <Fact labelId="order-ops.assignment-how">
          <Reason reason={view.headline} />
          {ruleName !== undefined && (
            <>
              {' · '}
              <bdi>{ruleName}</bdi>
            </>
          )}
        </Fact>
      )}
      {view.hops > 0 && (
        <Fact labelId="order-ops.assignment-hops">
          <Count value={view.hops} />
        </Fact>
      )}
    </dl>
  );
}

/** Flagged: the order used up its hand-overs and waits for a manager. Words, not colour alone. */
function FlaggedBadge(): ReactNode {
  const { i18n } = useLingui();
  return (
    <Badge variant="warning" className="justify-self-start">
      {i18n._('order-ops.assignment-flagged')}
    </Badge>
  );
}

interface AssignmentPanelProps {
  readonly order: OrderDetailDto;
  readonly scope: StoreScope | null;
  /** Requests go to the order's store. */
  readonly ready: boolean;
}

/**
 * Who holds the order and how it got to them, with the latest changes. Assign or Change is offered only when the
 * server lists `assign` among the caller's actions on this order (R1).
 */
export function AssignmentPanel({ order, scope, ready }: AssignmentPanelProps): ReactNode {
  const { i18n } = useLingui();
  const [open, setOpen] = useState(false);
  const view = assignmentPanelOf(order);
  const ruleName = useAssignRuleName(ready ? scope : null, view.ruleId);
  return (
    <div className="grid gap-3">
      <Facts view={view} ruleName={ruleName} />
      {view.flagged && <FlaggedBadge />}
      {order.allowedActions.includes('assign') && (
        <Button
          variant="outline"
          size="sm"
          className="justify-self-start"
          disabled={!ready}
          onClick={() => {
            setOpen(true);
          }}
        >
          {i18n._(order.assigneeId === null ? 'order-ops.assignment-assign' : 'order-ops.assignment-change')}
        </Button>
      )}
      <History history={view.history} />
      {open && (
        <AssignDialog
          scope={scope}
          orderIds={[order.id]}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}
