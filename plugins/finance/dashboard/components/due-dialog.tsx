import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type ReactNode, useState } from 'react';
import type { EntrySpec } from '../model/entry';
import { EntryDialog } from './entry-dialog';

interface DueDialogProps<D extends object> {
  readonly scope: StoreScope | null;
  readonly due: D;
  readonly specOf: (due: D) => EntrySpec;
  readonly nowOf: (error: unknown) => Partial<D> | undefined;
  readonly onClose: () => void;
  readonly children?: (due: D) => ReactNode;
}

export function DueDialog<D extends object>(props: DueDialogProps<D>): ReactNode {
  const { scope, specOf, nowOf, onClose, children } = props;
  const [due, setDue] = useState(props.due);
  return (
    <EntryDialog
      scope={scope}
      spec={specOf(due)}
      onClose={onClose}
      onRefused={(error) => {
        setDue({ ...due, ...nowOf(error) });
      }}
    >
      {children?.(due)}
    </EntryDialog>
  );
}
