import type { ReactNode } from 'react';
import { ActionButton } from './action-button';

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
  return (
    <div className="flex flex-wrap gap-2">
      {actions
        .filter(({ isOpen }) => isOpen)
        .map(({ labelId, onPress }) => (
          <ActionButton key={labelId} labelId={labelId} of={of} onPress={onPress} />
        ))}
    </div>
  );
}
