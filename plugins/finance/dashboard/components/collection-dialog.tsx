import { Modal, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type CarrierCashView, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { DIALOG_TEST_ID } from '../constants';
import { type CollectionState, useCollectionForm } from '../hooks/use-collection-form';
import { useWords } from '../hooks/use-words';
import { HOME_CURRENCY } from '../model/amount';
import { heldNowOf } from '../model/errors';
import { Problem } from './atoms';
import { CollectionOptions } from './collection-options';
import { CollectionReasons } from './collection-reasons';
import { CollectionSummary, HeldChanged } from './collection-summary';
import { AmountField } from './entry-fields';
import { LoadError } from './list-states';
import { UnknownEnds } from './unknown-ends';

export interface CarrierDialogProps {
  readonly scope: StoreScope | null;
  readonly carrier: CarrierCashView;
  readonly onClose: () => void;
}

function CollectionFields({ collection }: { readonly collection: CollectionState }): ReactNode {
  const { i18n } = useLingui();
  const { form, change, problems, held, wallet, figures, preview, error, saveError, retry } = collection;
  const isTold = heldNowOf(error) !== undefined;
  const part = { form, held, problems, onChange: change };
  const { answer } = wallet;
  return (
    <div className="grid grid-cols-1 gap-4">
      <HeldChanged held={figures.changed} />
      <CollectionSummary preview={preview} />
      <AmountField
        labelId="finance.amount-received"
        hint={i18n._('finance.amount-received-hint')}
        value={form.amount}
        currency={HOME_CURRENCY}
        problemId={problems.amount}
        onChange={(amount) => {
          change({ amount });
        }}
      />
      <CollectionReasons {...part} preview={preview} />
      {answer.isError && <LoadError error={answer.error} onRetry={() => void answer.refetch()} />}
      <CollectionOptions {...part} wallet={wallet} openCharges={figures.shown.openCharges} />
      {!isTold && saveError !== null && <Problem error={saveError} />}
      {!isTold && saveError === null && error !== null && <LoadError error={error} onRetry={retry} />}
      <UnknownEnds
        error={error}
        onLeaveOut={(ids) => {
          change({ isLeftOut: { ...form.isLeftOut, ...Object.fromEntries(ids.map((id) => [id, true])) } });
        }}
      />
    </div>
  );
}

export function CollectionDialog({ scope, carrier, onClose }: CarrierDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { money } = useWords();
  const collection = useCollectionForm(scope, carrier, onClose);
  const { preview, isReady, isSaving, record } = collection;
  const label =
    isReady && preview !== undefined
      ? i18n._('finance.record-amount', { amount: money(preview.receivedAmount) })
      : i18n._('finance.record-collection');
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('finance.collection-from', { name: isolateName(carrier.name) })}
      description={i18n._('finance.collection-body')}
      closeLabel={i18n._('finance.cancel')}
      submit={{ label, pending: isSaving || !isReady, background: !isSaving, onSubmit: record }}
      onClose={onClose}
    >
      <CollectionFields collection={collection} />
    </Modal>
  );
}
