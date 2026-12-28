import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { StockSheetPreview } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { SHEET_TEST_ID } from '../constants';
import { PanelFrame } from './panel-frame';
import { SheetReview } from './sheet-review';
import { SheetUpload } from './sheet-upload';

interface SheetPanelProps {
  readonly scope: StoreScope | null;
  readonly onBack: () => void;
}

export function SheetPanel({ scope, onBack }: SheetPanelProps): ReactNode {
  const { i18n } = useLingui();
  const [preview, setPreview] = useState<StockSheetPreview | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  return (
    <PanelFrame
      testId={SHEET_TEST_ID}
      title={i18n._('inventory.sheet')}
      hint={i18n._(preview === null ? 'inventory.sheet-hint' : 'inventory.sheet-review-hint')}
      isBusy={isBusy}
      onBack={onBack}
    >
      {preview === null ? (
        <SheetUpload scope={scope} onPreviewed={setPreview} />
      ) : (
        <SheetReview
          key={preview.importId}
          scope={scope}
          preview={preview}
          onRestart={() => {
            setPreview(null);
          }}
          onFinish={onBack}
          onBusy={setIsBusy}
        />
      )}
    </PanelFrame>
  );
}
