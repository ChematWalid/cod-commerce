import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

interface SwitchStoreProps {
  readonly storeId: string;
  readonly storeNameOf: (storeId: string) => string | null;
  readonly onSwitch: (storeId: string) => void;
}

export function SwitchStore({ storeId, storeNameOf, onSwitch }: SwitchStoreProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <TapButton
      variant="outline"
      className="h-auto whitespace-normal"
      onClick={() => {
        onSwitch(storeId);
      }}
    >
      {i18n._('inventory.switch-to', { name: isolateName(storeNameOf(storeId) ?? storeId) })}
    </TapButton>
  );
}
