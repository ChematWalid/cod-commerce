import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { PackagingView } from '@cod/shared';

export interface PackagingDialogProps {
  readonly scope: StoreScope | null;
  readonly packaging: PackagingView;
  readonly onClose: () => void;
}
