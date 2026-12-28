import type { BulkProcessBody } from '@cod/shared';
import { Modal, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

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
  /** What the scanner last said, over which the question lies. */
  readonly notice: ReactNode;
}

type BulkConfirmProps = Omit<ScanBulkProps, 'pending' | 'asking'> & { readonly asking: BulkOutcome };

function BulkConfirm({ count, asking, onAsk, onConfirm, notice }: BulkConfirmProps): ReactNode {
  const { i18n } = useLingui();
  const close = () => {
    onAsk(null);
  };
  return (
    <Modal
      scannerSafe
      title={i18n._('returns.scan-confirm-title')}
      description={i18n._(CONFIRM_IDS[asking], { count })}
      closeLabel={i18n._('returns.close')}
      submit={{
        label: i18n._(BUTTON_IDS[asking], { count }),
        destructive: asking === 'damaged',
        onSubmit: () => {
          onConfirm(asking);
          close();
        },
      }}
      onClose={close}
    >
      {notice}
    </Modal>
  );
}

/** One outcome for every pending return, each behind its question. */
export function ScanBulk({ count, pending, asking, onAsk, onConfirm, notice }: ScanBulkProps): ReactNode {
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
      {asking !== null && <BulkConfirm {...{ count, asking, onAsk, onConfirm, notice }} />}
    </>
  );
}
