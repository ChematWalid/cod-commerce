import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { StockSheetPreview } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { SHEET_TEST_ID } from '../constants';
import type { SheetStep } from '../model/sheet-run';
import { PanelFrame } from './panel-frame';
import { SheetReview } from './sheet-review';
import { SheetUpload } from './sheet-upload';

const HINT_IDS: Readonly<Record<SheetStep | 'file', string | null>> = {
  file: 'inventory.sheet-hint',
  review: 'inventory.sheet-review-hint',
  saving: 'inventory.sheet-saving-hint',
  stopped: null,
  done: null,
};

interface SheetPanelProps {
  readonly scope: StoreScope | null;
  readonly onBack: () => void;
}

export function SheetPanel({ scope, onBack }: SheetPanelProps): ReactNode {
  const { i18n } = useLingui();
  const [preview, setPreview] = useState<StockSheetPreview | null>(null);
  const [reached, setReached] = useState<SheetStep>('review');
  const step = preview === null ? 'file' : reached;
  const hintId = HINT_IDS[step];
  return (
    <PanelFrame
      testId={SHEET_TEST_ID}
      title={i18n._('inventory.sheet')}
      hint={hintId === null ? null : i18n._(hintId)}
      step={step}
      isBusy={step === 'saving'}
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
            setReached('review');
          }}
          onFinish={onBack}
          onStep={setReached}
        />
      )}
    </PanelFrame>
  );
}
