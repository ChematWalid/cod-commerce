import type { BulkProcessBody } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { TapButton } from './atoms';
import { Modal } from './modal';

export type BulkOutcome = BulkProcessBody['outcome'];

const BUTTON_IDS: Readonly<Record<BulkOutcome, string>> = {
  restock: 'returns.scan-bulk-restock',
  damaged: 'returns.scan-bulk-damaged',
};
const CONFIRM_IDS: Readonly<Record<BulkOutcome, string>> = {
  restock: 'returns.scan-confirm-restock',
  damaged: 'returns.scan-confirm-damaged',
};

interface ScanBulkProps {
  readonly count: number;
  readonly pending: boolean;
  readonly asking: BulkOutcome | null;
  readonly onAsk: (outcome: BulkOutcome | null) => void;
  readonly onConfirm: (outcome: BulkOutcome) => void;
}

/** One outcome for every pending return, each behind its question. */
export function ScanBulk({ count, pending, asking, onAsk, onConfirm }: ScanBulkProps): ReactNode {
  const { i18n } = useLingui();
  const labelOf = (outcome: BulkOutcome) => i18n._(BUTTON_IDS[outcome], { count });
  const button = (outcome: BulkOutcome) => (
    <TapButton
      variant={outcome === 'restock' ? 'default' : 'outline'}
      disabled={pending}
      aria-busy={pending}
      onClick={() => {
        onAsk(outcome);
      }}
    >
      {labelOf(outcome)}
    </TapButton>
  );
  return (
    <>
      {button('restock')}
      {button('damaged')}
      {asking !== null && (
        <Modal
          title={i18n._('returns.scan-confirm-title')}
          description={i18n._(CONFIRM_IDS[asking], { count })}
          closeLabel={i18n._('returns.close')}
          submit={{
            label: labelOf(asking),
            destructive: asking === 'damaged',
            onSubmit: () => {
              onConfirm(asking);
              onAsk(null);
            },
          }}
          onClose={() => {
            onAsk(null);
          }}
        />
      )}
    </>
  );
}
