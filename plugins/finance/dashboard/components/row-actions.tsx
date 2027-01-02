import { ActionButton } from '@cod/plugin-merchant-shell/shell-api';
import type { ReactNode } from 'react';

export interface RowAction {
  readonly isOpen: boolean;
  readonly labelId: string;
  readonly onPress: () => void;
}

interface RowActionsProps {
  readonly of: string;
  readonly actions: readonly RowAction[];
}

export function RowActions({ of, actions }: RowActionsProps): ReactNode {
  const open = actions.filter(({ isOpen }) => isOpen);
  if (open.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {open.map(({ labelId, onPress }) => (
        <ActionButton key={labelId} labelId={labelId} of={of} onPress={onPress} />
      ))}
    </div>
  );
}
