import type { ComponentType, ReactNode } from 'react';
import type { ItemDialog } from '../model/stock-view';
import { AdjustDialog } from './adjust-dialog';
import type { ItemDialogProps, OpenDialog } from './dialog-props';
import { EditDialog } from './edit-dialog';
import { MoveToOptionDialog } from './move-to-option-dialog';
import { StopDialog } from './stop-dialog';
import { TransferDialog } from './transfer-dialog';

const DIALOGS: Readonly<Record<ItemDialog, ComponentType<ItemDialogProps>>> = {
  adjust: AdjustDialog,
  edit: EditDialog,
  stop: StopDialog,
  transfer: TransferDialog,
  'move-to-option': MoveToOptionDialog,
};

export function ItemDialogs({
  open,
  ...props
}: Omit<ItemDialogProps, 'item'> & { readonly open: OpenDialog }): ReactNode {
  const Dialog = DIALOGS[open.dialog];
  return <Dialog {...props} item={open.item} />;
}
