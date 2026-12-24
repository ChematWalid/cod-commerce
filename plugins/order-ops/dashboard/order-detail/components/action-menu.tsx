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
import { MENU_BLOCKED_TEST_ID, ORDER_MORE_ACTIONS_TEST_ID } from '../constants';
import { type MenuItem, menuItemsOf } from '../model/menu';

interface ActionMenuProps {
  /** What the server lists for this caller and order; nothing here decides what is allowed. */
  readonly allowedActions: readonly string[];
  /** Rows that cannot be used now, each with the sentence that says why and what to do instead. */
  readonly blocked: Readonly<Record<string, string>>;
  readonly disabled: boolean;
  readonly onSelect: (action: string) => void;
}

interface MenuRowProps {
  readonly item: MenuItem;
  readonly reasonId: string | undefined;
  readonly onSelect: (action: string) => void;
}

/** A row that cannot be used stays readable: the label is muted, the reason under it is not. */
function BlockedRow({ item, reasonId }: { readonly item: MenuItem; readonly reasonId: string }): ReactNode {
  const { i18n } = useLingui();
  return (
    <DropdownMenuItem
      disabled
      className="min-h-11 flex-col items-start gap-1 data-disabled:opacity-100"
      data-testid={MENU_BLOCKED_TEST_ID}
    >
      <span className="text-muted-foreground">{i18n._(item.labelId)}</span>
      <span className="text-xs text-pretty whitespace-normal">{i18n._(reasonId)}</span>
    </DropdownMenuItem>
  );
}

function MenuRow({ item, reasonId, onSelect }: MenuRowProps): ReactNode {
  const { i18n } = useLingui();
  if (reasonId !== undefined) return <BlockedRow item={item} reasonId={reasonId} />;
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
export function ActionMenu({ allowedActions, blocked, disabled, onSelect }: ActionMenuProps): ReactNode {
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
      <DropdownMenuContent align="end" className="w-72 max-w-full">
        {items.map((item, index) => (
          <Fragment key={item.action}>
            {index > 0 && index === firstDestructive && <DropdownMenuSeparator />}
            <MenuRow item={item} reasonId={blocked[item.action]} onSelect={onSelect} />
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
