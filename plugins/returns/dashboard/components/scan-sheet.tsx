import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@vendure/dashboard';
import { type ReactNode, useRef } from 'react';
import { SCAN_TEST_ID } from '../constants';
import { useScanSheet } from '../hooks/use-scan-sheet';
import type { ScanListState } from '../hooks/use-scan-list';
import type { useScanReport } from '../hooks/use-scan-report';
import { pendingIds } from '../model/scan-list';
import { TapButton } from './atoms';
import { ReturnDialogById } from './return-dialog';
import { ScanBulk } from './scan-bulk';
import { ScanInput } from './scan-input';
import { ScanRows } from './scan-rows';

export interface ScanSheetProps {
  readonly scope: StoreScope | null;
  readonly list: ScanListState;
  readonly speaker: ReturnType<typeof useScanReport>;
  readonly onClose: () => void;
}

/** The last outcome, seen and announced in the same words. */
function Said({ message }: { readonly message: ScanSheetProps['speaker']['message'] }): ReactNode {
  const { i18n } = useLingui();
  return (
    <p role="status" aria-live="polite" className="min-h-10 text-sm font-medium">
      {message !== null && (
        <span key={message.sequence} className={message.tone === 'miss' ? 'text-destructive' : undefined}>
          {i18n._(message.id, message.values)}
        </span>
      )}
    </p>
  );
}

interface ScanFooterProps {
  readonly sheet: ReturnType<typeof useScanSheet>;
  readonly list: ScanListState;
  readonly notice: ReactNode;
}

function ScanFooter({ sheet, list, notice }: ScanFooterProps): ReactNode {
  const { i18n } = useLingui();
  const count = pendingIds(list.entries).length;
  return (
    <SheetFooter className="flex-row flex-wrap">
      {sheet.actions.canProcess && count > 0 && (
        <ScanBulk
          count={count}
          pending={sheet.bulk.pending}
          asking={sheet.asking}
          onAsk={sheet.setAsking}
          onConfirm={sheet.bulk.run}
          notice={notice}
        />
      )}
      {list.entries.some(({ status }) => status === 'done') && (
        <TapButton variant="outline" onClick={sheet.clearDone}>
          {i18n._('returns.scan-clear-done')}
        </TapButton>
      )}
    </SheetFooter>
  );
}

function ScanHeader({ isBusy, onClose }: { readonly isBusy: boolean; readonly onClose: () => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <SheetHeader>
      <SheetTitle>{i18n._('returns.scan-open')}</SheetTitle>
      <SheetDescription>{i18n._('returns.scan-hint')}</SheetDescription>
      <TapButton variant="outline" className="self-start" disabled={isBusy} onClick={onClose}>
        {i18n._('returns.close')}
      </TapButton>
    </SheetHeader>
  );
}

/** The dialog of the scanned return being processed. */
function OpenedReturn({ sheet, notice }: Pick<ScanFooterProps, 'sheet' | 'notice'>): ReactNode {
  const { openId, actions, snapshot } = sheet;
  if (openId === null) return null;
  return <ReturnDialogById key={openId} id={openId} {...actions} notice={notice} snapshot={snapshot} />;
}

/** The scan field, what was scanned, and the dialog of the return being processed. */
export function ScanSheet({ scope, list, speaker, onClose }: ScanSheetProps): ReactNode {
  const { i18n } = useLingui();
  const input = useRef<HTMLInputElement>(null);
  const sheet = useScanSheet({ scope, list, report: speaker.report, input });
  // Rendered again inside whatever lies over the sheet: a screen reader hears only the topmost layer.
  const notice = <Said message={speaker.message} />;
  return (
    <Sheet
      open
      onOpenChange={(next) => {
        // A bulk answer is told in this sheet, so it stays until the answer is in.
        if (!next && !sheet.bulk.pending) onClose();
      }}
    >
      <SheetContent
        data-testid={SCAN_TEST_ID}
        initialFocus={input}
        side={i18n.locale.startsWith('ar') ? 'left' : 'right'}
        showCloseButton={false}
        className="overflow-y-auto data-[side=left]:w-full data-[side=right]:w-full"
      >
        <ScanHeader isBusy={sheet.bulk.pending} onClose={onClose} />
        <div className="grid content-start gap-3 px-4">
          <ScanInput input={input} onRead={sheet.read} isSoundOn={speaker.isSoundOn} onSound={speaker.setIsSoundOn} />
          {notice}
          <ScanRows entries={list.entries} canProcess={sheet.actions.canProcess} onOpen={sheet.setOpenId} />
        </div>
        <ScanFooter sheet={sheet} list={list} notice={notice} />
        <OpenedReturn sheet={sheet} notice={notice} />
      </SheetContent>
    </Sheet>
  );
}
