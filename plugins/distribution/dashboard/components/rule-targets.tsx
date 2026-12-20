import type { AssignmentSummaryMember } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Badge } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { STATE_PRESENTATION } from '../model/state-labels';
import { CheckList } from './check-list';
import { Note } from './states';

/** What the page knows of the team list. */
export interface TargetsMembers {
  /** The team list, or `undefined` while it is not known (loading, or the caller may not read it). */
  readonly members: readonly AssignmentSummaryMember[] | undefined;
  /** The caller may not read the team list: the picker says so and keeps what is stored. */
  readonly forbidden: boolean;
}

interface TargetsProps extends TargetsMembers {
  readonly picked: readonly string[];
  readonly error: string | undefined;
  readonly onChange: (picked: readonly string[]) => void;
}

/**
 * Who a matching order goes to: the members the team list offers (an inactive one cannot take orders, so it is left
 * out), each with their state. A target the list does not hold shows as "Unknown member" and can be unticked.
 */
export function RuleTargets(props: TargetsProps): ReactNode {
  const { i18n } = useLingui();
  const offered = (props.members ?? []).filter(({ state }) => state !== 'inactive');
  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-medium">{i18n._('distribution.targets-title')}</legend>
      <p className="text-muted-foreground text-xs">{i18n._('distribution.targets-hint')}</p>
      {props.forbidden && <Note messageId="distribution.targets-forbidden" />}
      {props.error !== undefined && (
        <p role="alert" className="text-destructive text-xs">
          {i18n._(props.error)}
        </p>
      )}
      <CheckList
        legend={i18n._('distribution.targets-title')}
        emptyId="distribution.targets-empty"
        unknownLabelId="distribution.unknown-member"
        items={offered.map((member) => ({
          id: member.administratorId,
          label: member.name ?? i18n._('distribution.unnamed-member'),
          hint: (
            <Badge variant={STATE_PRESENTATION[member.state].variant}>
              {i18n._(STATE_PRESENTATION[member.state].messageId)}
            </Badge>
          ),
        }))}
        picked={props.picked}
        onChange={props.onChange}
      />
    </fieldset>
  );
}
