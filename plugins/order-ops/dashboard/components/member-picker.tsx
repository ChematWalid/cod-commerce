import { LtrRun, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { AssignmentSummaryMember } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Badge, Button, Input, Label, RadioGroup, RadioGroupItem } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { ASSIGN_MEMBER_LIST_TEST_ID } from '../constants';
import { useAssignMembers } from '../hooks/use-assign-members';
import { isForbidden, MEMBER_HINTS, pickableMembers, UNASSIGN_CHOICE } from '../model/assign';
import { LoadingRows } from './list-states';

interface PickerProps {
  readonly scope: StoreScope | null;
  readonly value: string | undefined;
  readonly onChange: (choice: string) => void;
}

/** "3 / 10" or just "3" when the member has no limit; read left to right in Arabic text too. */
function LoadText({ member }: { readonly member: AssignmentSummaryMember }): ReactNode {
  const { i18n } = useLingui();
  const limit = member.maxOpenOrders === null ? '' : ` / ${String(member.maxOpenOrders)}`;
  return (
    <span className="text-muted-foreground text-xs">
      {i18n._('order-ops.assign-open')} <LtrRun>{`${String(member.openOrders)}${limit}`}</LtrRun>
    </span>
  );
}

/** One member: their name, load, and (paused or full) the state with a hint; they stay selectable. */
function MemberRow({
  member,
  baseId,
}: {
  readonly member: AssignmentSummaryMember;
  readonly baseId: string;
}): ReactNode {
  const { i18n } = useLingui();
  const hint = MEMBER_HINTS[member.state];
  const id = `${baseId}-${member.administratorId}`;
  return (
    <div className="flex min-h-11 items-start gap-3 py-2">
      <RadioGroupItem
        id={id}
        value={member.administratorId}
        aria-describedby={hint === undefined ? undefined : `${id}-hint`}
        className="mt-1"
      />
      <div className="grid min-w-0 gap-0.5">
        <Label htmlFor={id} className="flex flex-wrap items-center gap-2 font-normal">
          <bdi className="[overflow-wrap:anywhere]">{member.name ?? i18n._('order-ops.assign-member-unnamed')}</bdi>
          {hint !== undefined && <Badge variant="outline">{i18n._(hint.stateId)}</Badge>}
        </Label>
        <LoadText member={member} />
        {hint !== undefined && (
          <span id={`${id}-hint`} className="text-muted-foreground text-xs">
            {i18n._(hint.hintId)}
          </span>
        )}
      </div>
    </div>
  );
}

interface SearchFieldProps {
  readonly id: string;
  readonly value: string;
  readonly onChange: (text: string) => void;
}

function SearchField({ id, value, onChange }: SearchFieldProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-1">
      <Label htmlFor={id}>{i18n._('order-ops.assign-search')}</Label>
      <Input
        id={id}
        type="search"
        value={value}
        autoComplete="off"
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </div>
  );
}

interface MemberListProps extends Omit<PickerProps, 'scope'> {
  readonly members: readonly AssignmentSummaryMember[];
}

function MemberList({ members, value, onChange }: MemberListProps): ReactNode {
  const { i18n } = useLingui();
  const baseId = useId();
  const [search, setSearch] = useState('');
  const shown = pickableMembers(members, search);
  return (
    <div className="grid gap-3">
      <SearchField id={`${baseId}-search`} value={search} onChange={setSearch} />
      <RadioGroup
        value={value ?? ''}
        onValueChange={onChange}
        data-testid={ASSIGN_MEMBER_LIST_TEST_ID}
        aria-label={i18n._('order-ops.assign-members')}
        className="max-h-64 gap-0 divide-y overflow-y-auto rounded-md border px-3"
      >
        <div className="flex min-h-11 items-center gap-3 py-2">
          <RadioGroupItem id={`${baseId}-none`} value={UNASSIGN_CHOICE} />
          <Label htmlFor={`${baseId}-none`} className="font-normal">
            {i18n._('order-ops.assign-unassign')}
          </Label>
        </div>
        {shown.map((member) => (
          <MemberRow key={member.administratorId} member={member} baseId={baseId} />
        ))}
      </RadioGroup>
      {shown.length === 0 && (
        <p role="status" className="text-muted-foreground text-sm">
          {i18n._(search.trim() === '' ? 'order-ops.assign-no-members' : 'order-ops.assign-no-match')}
        </p>
      )}
    </div>
  );
}

/**
 * Who the orders go to: "Unassign" and the team, paused and full members shown with their state but still pickable,
 * inactive ones left out. The team is the distribution summary, so the callers it refuses get a plain note (D4424).
 */
export function MemberPicker({ scope, value, onChange }: PickerProps): ReactNode {
  const { i18n } = useLingui();
  const summary = useAssignMembers(scope);
  if (summary.isSuccess) return <MemberList members={summary.data.members} value={value} onChange={onChange} />;
  if (!summary.isError) return <LoadingRows />;
  const forbidden = isForbidden(summary.error);
  return (
    <div role="alert" className="grid justify-items-start gap-2 text-sm">
      <p>{i18n._(forbidden ? 'order-ops.assign-members-forbidden' : 'order-ops.assign-members-error')}</p>
      {!forbidden && (
        <Button type="button" variant="outline" size="sm" onClick={() => void summary.refetch()}>
          {i18n._('order-ops.retry')}
        </Button>
      )}
    </div>
  );
}
