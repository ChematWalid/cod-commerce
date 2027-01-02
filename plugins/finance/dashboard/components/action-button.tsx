import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

interface ActionButtonProps {
  readonly labelId: string;
  readonly of: string;
  readonly isMain?: boolean;
  readonly onPress: () => void;
}

export function ActionButton({ labelId, of, isMain = false, onPress }: ActionButtonProps): ReactNode {
  const { i18n } = useLingui();
  const action = i18n._(labelId);
  return (
    <TapButton
      variant={isMain ? 'default' : 'outline'}
      className="h-auto max-w-full whitespace-normal"
      aria-label={i18n._('finance.action-on', { action, name: isolateName(of) })}
      onClick={onPress}
    >
      {action}
    </TapButton>
  );
}
