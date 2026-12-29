import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, type StockVariantView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { STOCK_KEYS } from '../constants';
import { editableFieldsOf } from '../model/edit-form';
import type { StoresChoice } from '../model/url-state';
import type { ItemDialog } from './dialog-props';

export interface RowActions {
  readonly held: ReadonlySet<string>;
  readonly activeStoreId: string | undefined;
  readonly storesChoice: StoresChoice | undefined;
  readonly storeNameOf: (storeId: string) => string | null;
  readonly onSwitch: (storeId: string) => void;
  readonly onOpen: (dialog: ItemDialog, item: StockVariantView) => void;
}

interface VariantActionsProps {
  readonly item: StockVariantView;
  readonly storeId: string;
  readonly actions: RowActions;
}

interface DialogItemProps {
  readonly dialog: ItemDialog;
  readonly labelId: string;
  readonly isDestructive?: boolean;
  readonly onPick: (dialog: ItemDialog) => void;
}

function DialogItem({ dialog, labelId, isDestructive = false, onPick }: DialogItemProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <DropdownMenuItem
      className="min-h-11"
      variant={isDestructive ? 'destructive' : 'default'}
      onClick={() => {
        onPick(dialog);
      }}
    >
      {i18n._(labelId)}
    </DropdownMenuItem>
  );
}

function VariantMenu({ item, actions }: Omit<VariantActionsProps, 'storeId'>): ReactNode {
  const { i18n } = useLingui();
  const { held, storesChoice, onOpen } = actions;
  const open = (dialog: ItemDialog): void => {
    onOpen(dialog, item);
  };
  const label = i18n._('inventory.more-of', { name: isolateName(item.name) });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="icon" variant="ghost" className="size-11" aria-label={label} />}>
        ⋮
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          className="min-h-11"
          render={<Link to="/inventory/movements" search={{ variantId: item.variantId, stores: storesChoice }} />}
        >
          {i18n._('inventory.see-movements')}
        </DropdownMenuItem>
        {held.has(STOCK_KEYS.transfer) && item.places !== undefined && (
          <DialogItem dialog="transfer" labelId="inventory.transfer" onPick={open} />
        )}
        {editableFieldsOf(held).size > 0 && <DialogItem dialog="edit" labelId="inventory.edit" onPick={open} />}
        {held.has(STOCK_KEYS.stopCounting) && (
          <DialogItem dialog="stop" labelId="inventory.stop" isDestructive onPick={open} />
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SwitchStore({ storeId, actions }: Omit<VariantActionsProps, 'item'>): ReactNode {
  const { i18n } = useLingui();
  const name = isolateName(actions.storeNameOf(storeId) ?? storeId);
  return (
    <TapButton
      variant="outline"
      className="h-auto whitespace-normal"
      onClick={() => {
        actions.onSwitch(storeId);
      }}
    >
      {i18n._('inventory.switch-to', { name })}
    </TapButton>
  );
}

export function VariantActions({ item, storeId, actions }: VariantActionsProps): ReactNode {
  const { i18n } = useLingui();
  if (storeId !== actions.activeStoreId) return <SwitchStore storeId={storeId} actions={actions} />;
  return (
    <div className="flex items-center justify-end gap-1">
      {actions.held.has(STOCK_KEYS.adjust) && (
        <TapButton
          variant="outline"
          aria-label={i18n._('inventory.adjust-of', { name: isolateName(item.name) })}
          onClick={() => {
            actions.onOpen('adjust', item);
          }}
        >
          {i18n._('inventory.adjust')}
        </TapButton>
      )}
      <VariantMenu item={item} actions={actions} />
    </div>
  );
}
