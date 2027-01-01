import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { StockVariantView } from '@cod/shared';

export type ItemDialog = 'adjust' | 'edit' | 'stop' | 'transfer';

export interface ItemDialogProps {
  readonly scope: StoreScope | null;
  readonly held: ReadonlySet<string>;
  readonly item: StockVariantView;
  readonly onClose: () => void;
}

export interface OpenDialog {
  readonly dialog: ItemDialog;
  readonly item: StockVariantView;
}
