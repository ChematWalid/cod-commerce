import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type ReactNode, useState } from 'react';
import { EntryDialog } from '../components/entry-dialog';
import type { EntrySpec } from '../model/entry';

export function useEntryDialog(scope: StoreScope | null) {
  const [spec, setSpec] = useState<EntrySpec | null>(null);
  const close = (): void => {
    setSpec(null);
  };
  const dialog: ReactNode = spec === null ? null : <EntryDialog scope={scope} spec={spec} onClose={close} />;
  return { openEntry: setSpec, dialog };
}
