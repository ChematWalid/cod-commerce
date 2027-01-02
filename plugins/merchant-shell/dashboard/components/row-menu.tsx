import { isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@vendure/dashboard';
import type { ReactNode } from 'react';

interface RowMenuProps<Action extends string> {
  readonly labelId: string;
  readonly name: string;
  readonly actions: readonly Action[];
  readonly labelIds: Readonly<Record<Action, string>>;
  readonly destructive?: Action;
  readonly onChoose: (action: Action) => void;
}

/** The rare actions of a row behind one button; `labelId` names the button after the row (`{name}`). */
export function RowMenu<Action extends string>(props: RowMenuProps<Action>): ReactNode {
  const { i18n } = useLingui();
  const { labelId, name, actions, labelIds, destructive, onChoose } = props;
  const label = i18n._(labelId, { name: isolateName(name) });
  if (actions.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="icon" variant="ghost" className="size-11" aria-label={label} />}>
        ⋮
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map((action) => (
          <DropdownMenuItem
            key={action}
            className="min-h-11"
            variant={action === destructive ? 'destructive' : 'default'}
            onClick={() => {
              onChoose(action);
            }}
          >
            {i18n._(labelIds[action])}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
