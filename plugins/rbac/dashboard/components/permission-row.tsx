import type { LocalizedLabel, PermissionKey } from '@cod/shared';
import { Switch } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { labelIn, useUiLanguage } from '../labels';
import { SensitiveBadge } from './sensitive-badge';

interface PermissionRowProps {
  readonly permission: {
    readonly key: PermissionKey;
    readonly sensitive: boolean;
    readonly label: LocalizedLabel;
    readonly help?: LocalizedLabel;
  };
  readonly checked: boolean;
  readonly onChange: (key: PermissionKey, on: boolean) => void;
}

/** One permission's switch. */
export function PermissionRow({ permission, checked, onChange }: PermissionRowProps): ReactNode {
  const language = useUiLanguage();
  const id = useId();
  const helpId = `${id}-help`;
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <div className="min-w-0">
        <label htmlFor={id} className="flex flex-wrap items-center gap-2 text-sm">
          {labelIn(permission.label, language)}
          {permission.sensitive && <SensitiveBadge />}
        </label>
        {permission.help && (
          <p id={helpId} className="text-muted-foreground text-xs">
            {labelIn(permission.help, language)}
          </p>
        )}
      </div>
      <Switch
        id={id}
        checked={checked}
        aria-describedby={permission.help && helpId}
        onCheckedChange={(on) => {
          onChange(permission.key, on);
        }}
      />
    </div>
  );
}
