import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type RefObject, useEffect, useRef, useState } from 'react';
import type { DialogActions } from '../components/return-dialog';
import type { BulkOutcome } from '../components/scan-bulk';
import type { Reading } from '../model/scan-burst';
import { type ScanList, type ScanReport, settled, without, withoutDone } from '../model/scan-list';
import { useDialogActions } from './use-dialog-actions';
import { useScanBulk } from './use-scan-bulk';
import { type Snapshot, useScanKeys } from './use-scan-keys';
import type { ScanListState } from './use-scan-list';
import { useScanner } from './use-scanner';

interface ScanSheetOptions {
  readonly scope: StoreScope | null;
  readonly list: ScanListState;
  readonly report: (report: ScanReport) => void;
  readonly input: RefObject<HTMLInputElement | null>;
}

/** Brings focus back to the scan field whenever nothing lies over it. */
function useFocusWhenClear(input: RefObject<HTMLInputElement | null>, isClear: boolean): void {
  useEffect(() => {
    if (!isClear) return undefined;
    // A frame later, after a closing dialog has handed focus back to what opened it.
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [input, isClear]);
}

/** Takes rows off the list; the pressed button leaves with them, so focus goes back to the scan field. */
function useRowRemoval(list: ScanListState, input: RefObject<HTMLInputElement | null>) {
  const drop = (next: (current: ScanList) => ScanList): void => {
    list.change(next);
    input.current?.focus();
  };
  return {
    remove: (id: string) => {
      drop((current) => without(current, id));
    },
    clearDone: () => {
      drop(withoutDone);
    },
  };
}

/** What the sheet does: look codes up, process one in its dialog or all at once. */
export function useScanSheet({ scope, list, report, input }: ScanSheetOptions) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [asking, setAsking] = useState<BulkOutcome | null>(null);
  const base = useDialogActions(scope, () => {
    setOpenId(null);
  });
  const actions: DialogActions = {
    ...base,
    onSettled: (row, result) => {
      list.change((current) => settled(current, [{ id: row.id, ...result }]));
      base.onSettled(row, result);
    },
    onCancelled: (row) => {
      list.change((current) => without(current, row.id));
      base.onCancelled(row);
    },
  };
  const lookUp = useScanner({ scope, list, report, onFirst: setOpenId });
  const read = (reading: Reading): void => {
    if ('code' in reading) void lookUp(reading.code);
    else report({ tone: 'miss', id: reading.refusal });
  };
  const snapshot = useRef<Snapshot | null>(null);
  useScanKeys({ input, snapshot, onRead: read });
  const bulk = useScanBulk({ scope, list, report });
  const { remove, clearDone } = useRowRemoval(list, input);
  const rows = { canProcess: actions.canProcess, onOpen: setOpenId, sending: bulk.sending, onRemove: remove };
  useFocusWhenClear(input, openId === null && asking === null);
  return { openId, asking, setAsking, actions, snapshot, read, bulk, rows, clearDone };
}
