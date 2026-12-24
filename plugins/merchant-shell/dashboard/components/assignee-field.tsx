import type { ReactNode } from 'react';
import { assigneeChoicesOf } from '../model/assignee-choices';
import type { StoreScope } from '../store-bound/store-query';
import { useAssignableMembers } from '../store-bound/use-assignable-members';
import { ChoiceField } from './filter-fields';

interface AssigneeFieldProps {
  readonly scope: StoreScope | null;
  readonly labels: { readonly field: string; readonly any: string; readonly me: string; readonly none: string };
  readonly value: string | undefined;
  readonly onChange: (value: string | undefined) => void;
}

/** Who handles it: the team when the caller may read it, else Me and Unassigned. */
export function AssigneeField({ scope, labels, value, onChange }: AssigneeFieldProps): ReactNode {
  const members = useAssignableMembers(scope);
  return (
    <ChoiceField
      label={labels.field}
      anyLabel={labels.any}
      value={value}
      choices={assigneeChoicesOf(members.data, labels)}
      // Not isPending: without the team permission the read never starts, and Me and Unassigned are all there is.
      disabled={members.isLoading}
      onChange={onChange}
    />
  );
}
