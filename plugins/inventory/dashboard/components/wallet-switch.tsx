import { useLingui } from '@lingui/react';
import { Label, Switch } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';

interface WalletSwitchProps {
  readonly isOn: boolean;
  readonly onChange: (isOn: boolean) => void;
}

export function WalletSwitch({ isOn, onChange }: WalletSwitchProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="flex min-h-11 max-w-xl items-start justify-between gap-3">
      <div className="grid gap-1">
        <Label htmlFor={id}>{i18n._('inventory.from-wallet')}</Label>
        <p id={`${id}-hint`} className="text-muted-foreground text-sm">
          {i18n._('inventory.from-wallet-hint')}
        </p>
      </div>
      <Switch
        id={id}
        className="me-3 shrink-0 after:-inset-y-3.5"
        aria-describedby={`${id}-hint`}
        checked={isOn}
        onCheckedChange={onChange}
      />
    </div>
  );
}
