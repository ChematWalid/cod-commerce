import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, type StockVariantView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { changeOfferOf, changesOf, type ItemDialog, type StoreReach } from '../model/stock-view';
import type { StoresChoice } from '../model/url-state';
import { SwitchStore } from './switch-store';

export interface RowActions extends StoreReach {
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
  const changes = changesOf(held, item);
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
        {changes.has('move-to-option') && (
          <DialogItem dialog="move-to-option" labelId="inventory.move-to-option" onPick={open} />
        )}
        {changes.has('transfer') && <DialogItem dialog="transfer" labelId="inventory.transfer" onPick={open} />}
        {changes.has('edit') && <DialogItem dialog="edit" labelId="inventory.edit" onPick={open} />}
        {changes.has('stop') && <DialogItem dialog="stop" labelId="inventory.stop" isDestructive onPick={open} />}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function VariantActions({ item, storeId, actions }: VariantActionsProps): ReactNode {
  const { i18n } = useLingui();
  if (changeOfferOf(storeId, item, actions) === 'switch') return <SwitchStore storeId={storeId} {...actions} />;
  if (storeId !== actions.activeStoreId) return null;
  return (
    <div className="flex items-center justify-end gap-1">
      {changesOf(actions.held, item).has('adjust') && (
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
