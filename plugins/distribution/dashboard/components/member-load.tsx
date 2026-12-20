import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import type { AssignmentSummary } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Badge } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { LOAD_LIST_TEST_ID } from '../constants';
import { STATE_PRESENTATION } from '../model/state-labels';

/** The members' loads: most open orders first, which is where a manager looks first. */
const byOpenDesc = (a: AssignmentSummary['members'][number], b: AssignmentSummary['members'][number]): number =>
  b.openOrders - a.openOrders;

function Counts({ summary }: { readonly summary: AssignmentSummary }): ReactNode {
  const { i18n } = useLingui();
  return (
    <dl className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
      <div className="flex gap-2">
        <dt className="text-muted-foreground">{i18n._('distribution.load-unassigned')}</dt>
        <dd className="font-medium tabular-nums">
          <LtrRun>{summary.unassignedOpen}</LtrRun>
        </dd>
      </div>
      <div className="flex gap-2">
        <dt className="text-muted-foreground">{i18n._('distribution.load-flagged')}</dt>
        <dd className="font-medium tabular-nums">
          <LtrRun>{summary.flagged}</LtrRun>
        </dd>
      </div>
    </dl>
  );
}

const HEAD_CELL = 'py-2 pe-3 text-start font-medium';

function LoadHead(): ReactNode {
  const { i18n } = useLingui();
  return (
    <thead role="rowgroup" className="sr-only md:not-sr-only md:table-header-group">
      <tr role="row" className="md:border-b">
        <th role="columnheader" scope="col" className={`px-3 ${HEAD_CELL}`}>
          {i18n._('distribution.col-member')}
        </th>
        <th role="columnheader" scope="col" className={HEAD_CELL}>
          {i18n._('distribution.col-open')}
        </th>
        <th role="columnheader" scope="col" className={HEAD_CELL}>
          {i18n._('distribution.col-state')}
        </th>
      </tr>
    </thead>
  );
}

function LoadRow({ member }: { readonly member: AssignmentSummary['members'][number] }): ReactNode {
  const { i18n } = useLingui();
  const { variant, messageId } = STATE_PRESENTATION[member.state];
  const open =
    member.maxOpenOrders === null
      ? member.openOrders
      : `${String(member.openOrders)} / ${String(member.maxOpenOrders)}`;
  return (
    <tr
      role="row"
      className="mb-2 grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-md border p-3 md:mb-0 md:table-row md:rounded-none md:border-0 md:border-b md:p-0"
    >
      <th role="rowheader" scope="row" className="text-start font-medium md:px-3 md:py-3">
        <bdi className="[overflow-wrap:anywhere]">{member.name ?? i18n._('distribution.unnamed-member')}</bdi>
      </th>
      <td role="cell" className="col-start-1 row-start-2 tabular-nums md:py-3 md:pe-3">
        <span className="text-muted-foreground md:sr-only">{i18n._('distribution.col-open')}: </span>
        <LtrRun>{open}</LtrRun>
      </td>
      <td role="cell" className="col-start-2 row-start-1 md:py-3 md:pe-3">
        <Badge variant={variant}>{i18n._(messageId)}</Badge>
      </td>
    </tr>
  );
}

/**
 * The team load: unassigned and flagged counts, then a table of members with open orders against their limit and a
 * state in words. A card per member on phones.
 */
export function MemberLoad({ summary }: { readonly summary: AssignmentSummary }): ReactNode {
  const { i18n } = useLingui();
  const members = summary.members.toSorted(byOpenDesc);
  return (
    <div>
      <Counts summary={summary} />
      {members.length === 0 ? (
        <p className="text-muted-foreground text-sm">{i18n._('distribution.load-empty')}</p>
      ) : (
        <table role="table" data-testid={LOAD_LIST_TEST_ID} className="block w-full text-sm md:table">
          <caption className="sr-only">{i18n._('distribution.load-caption')}</caption>
          <LoadHead />
          <tbody role="rowgroup" className="block md:table-row-group">
            {members.map((member) => (
              <LoadRow key={member.administratorId} member={member} />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
