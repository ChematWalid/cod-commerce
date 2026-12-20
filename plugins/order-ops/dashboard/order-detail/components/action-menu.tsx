import { useLingui } from '@lingui/react';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@vendure/dashboard';
import { Fragment, type ReactNode } from 'react';
import { ORDER_MORE_ACTIONS_TEST_ID } from '../constants';
import { type MenuItem, menuItemsOf } from '../model/menu';

interface ActionMenuProps {
  /** What the server lists for this caller and order; nothing here decides what is allowed. */
  readonly allowedActions: readonly string[];
  readonly disabled: boolean;
  readonly onSelect: (action: string) => void;
}

interface MenuRowProps {
  readonly item: MenuItem;
  readonly onSelect: (action: string) => void;
}

function MenuRow({ item, onSelect }: MenuRowProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <DropdownMenuItem
      variant={item.destructive ? 'destructive' : 'default'}
      className="min-h-11"
      onClick={() => {
        onSelect(item.action);
      }}
    >
      {i18n._(item.labelId)}
    </DropdownMenuItem>
  );
}

/** The More actions menu: one row per action the server allows, the destructive ones set apart at the end. */
export function ActionMenu({ allowedActions, disabled, onSelect }: ActionMenuProps): ReactNode {
  const { i18n } = useLingui();
  const items = menuItemsOf(allowedActions);
  if (items.length === 0) return null;
  const firstDestructive = items.findIndex((item) => item.destructive);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={disabled}
            data-testid={ORDER_MORE_ACTIONS_TEST_ID}
          />
        }
      >
        {i18n._('order-ops.detail-more-actions')}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((item, index) => (
          <Fragment key={item.action}>
            {index > 0 && index === firstDestructive && <DropdownMenuSeparator />}
            <MenuRow item={item} onSelect={onSelect} />
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
