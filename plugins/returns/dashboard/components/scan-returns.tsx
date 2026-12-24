import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { useScanList } from '../hooks/use-scan-list';
import { useScanReport } from '../hooks/use-scan-report';
import { TapButton } from './atoms';
import { ScanSheet } from './scan-sheet';

/** "Scan returns" and its sheet; what was scanned stays when the sheet closes. */
export function ScanReturns({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const { i18n } = useLingui();
  const list = useScanList();
  const speaker = useScanReport();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <TapButton
        variant="outline"
        className="justify-self-end"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {i18n._('returns.scan-open')}
      </TapButton>
      {isOpen && (
        <ScanSheet
          scope={scope}
          list={list}
          speaker={speaker}
          onClose={() => {
            setIsOpen(false);
          }}
        />
      )}
    </>
  );
}
