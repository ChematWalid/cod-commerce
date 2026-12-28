import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { StockVariantView } from '@cod/shared';
import type { ComponentType, ReactNode } from 'react';
import { AdjustDialog } from './adjust-dialog';
import { EditDialog } from './edit-dialog';
import { StopDialog } from './stop-dialog';
import type { ItemDialog } from './variant-actions';

export interface OpenDialog {
  readonly dialog: ItemDialog;
  readonly item: StockVariantView;
}

export interface ItemDialogProps {
  readonly scope: StoreScope | null;
  readonly held: ReadonlySet<string>;
  readonly item: StockVariantView;
  readonly onClose: () => void;
}

const DIALOGS: Readonly<Record<ItemDialog, ComponentType<ItemDialogProps>>> = {
  adjust: AdjustDialog,
  edit: EditDialog,
  stop: StopDialog,
};

export function ItemDialogs({
  open,
  ...props
}: Omit<ItemDialogProps, 'item'> & { readonly open: OpenDialog }): ReactNode {
  const Dialog = DIALOGS[open.dialog];
  return <Dialog {...props} item={open.item} />;
}
