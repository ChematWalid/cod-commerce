import { isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { TapButton } from './tap-button';

interface ActionButtonProps {
  readonly labelId: string;
  readonly of: string;
  readonly onPress: () => void;
}

/** The button of an action on one row, read out with the row's name; its label wraps only where the rows are cards. */
export function ActionButton({ labelId, of, onPress }: ActionButtonProps): ReactNode {
  const { i18n } = useLingui();
  const action = i18n._(labelId);
  return (
    <TapButton
      variant="outline"
      className="h-auto max-w-full whitespace-normal @4xl:whitespace-nowrap"
      aria-label={i18n._('shell.action-on', { action, name: isolateName(of) })}
      onClick={onPress}
    >
      {action}
    </TapButton>
  );
}
