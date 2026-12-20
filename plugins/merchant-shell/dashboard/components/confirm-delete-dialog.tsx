import { useLingui } from '@lingui/react';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
} from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { isolatedText } from '../model/isolated-text';

/** The calling plugin's catalogue ids; `body` takes the item's name as `{name}`. */
export interface ConfirmDeleteMessageIds {
  readonly title: string;
  readonly body: string;
  readonly cancel: string;
  readonly confirm: string;
}

export interface ConfirmDeleteDialogProps<Item> {
  /** The item to delete; `null` keeps the dialog closed. */
  readonly item: Item | null;
  readonly nameOf: (item: Item) => string;
  /** How many the item stands for, given to the title and body as `{count}` for their plural forms. */
  readonly countOf?: (item: Item) => number;
  readonly messageIds: ConfirmDeleteMessageIds;
  readonly pending: boolean;
  readonly onConfirm: (item: Item) => void;
  readonly onClose: () => void;
}

/** Asks before an item is deleted. */
export function ConfirmDeleteDialog<Item>(props: ConfirmDeleteDialogProps<Item>): ReactNode {
  const { item, messageIds, pending, onConfirm, onClose } = props;
  const { i18n } = useLingui();
  const name = item === null ? '' : isolatedText(props.nameOf(item));
  const count = item === null ? 0 : props.countOf?.(item);
  return (
    <AlertDialog
      open={item !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{i18n._(messageIds.title, { count })}</AlertDialogTitle>
          <AlertDialogDescription>{i18n._(messageIds.body, { name, count })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{i18n._(messageIds.cancel)}</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => {
              if (item !== null) onConfirm(item);
            }}
          >
            {i18n._(messageIds.confirm)}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
