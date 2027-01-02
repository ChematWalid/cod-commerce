import { Modal, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type CarrierCashView, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { DIALOG_TEST_ID } from '../constants';
import { type CollectionState, useCollectionForm } from '../hooks/use-collection-form';
import { useReveal } from '../hooks/use-reveal';
import { useWords } from '../hooks/use-words';
import { HOME_CURRENCY } from '../model/amount';
import { CollectionNote } from './collection-note';
import { CollectionOptions } from './collection-options';
import { CollectionReasons } from './collection-reasons';
import { CollectionSummary, HeldChanged, WorkingOut } from './collection-summary';
import { AmountField } from './entry-fields';
import { LoadError } from './list-states';
import { ReceivedEarlier } from './received-on';
import { WorkedOutFailure } from './worked-out-failure';

export interface CarrierDialogProps {
  readonly scope: StoreScope | null;
  readonly carrier: CarrierCashView;
  readonly onClose: () => void;
}

interface ReceivedEarlierProps {
  readonly day: string;
  readonly openedOn: string;
}

function ReceivedEarlier({ day, openedOn }: ReceivedEarlierProps): ReactNode {
  const { i18n } = useLingui();
  if (day === openedOn) return null;
  return (
    <p role="status" className="text-sm">
      {i18n._('finance.received-on')} <Day at={receivedAtOf(day)} />
    </p>
  );
}

function CollectionFields({ collection }: { readonly collection: CollectionState }): ReactNode {
  const { i18n } = useLingui();
  const { form, change, problems, held, wallet, figures, preview } = collection;
  const part = { form, held, problems, onChange: change };
  const ordersInIt = useReveal<HTMLFieldSetElement>();
  return (
    <div className="grid grid-cols-1 gap-4">
      <HeldChanged held={figures.changed} />
      <WorkingOut isShown={collection.isWorkingOut} />
      <CollectionSummary preview={preview} />
      <ReceivedEarlier day={form.receivedOn} openedOn={collection.openedOn} />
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
      <CollectionReasons {...part} preview={preview} onSeeOrdersInIt={ordersInIt.reveal} />
      {wallet.answer.isError && <LoadError error={wallet.answer.error} onRetry={() => void wallet.answer.refetch()} />}
      <CollectionOptions
        {...part}
        today={collection.openedOn}
        wallet={wallet}
        openCharges={figures.shown.openCharges}
        ordersInIt={ordersInIt.target}
      />
      <WorkedOutFailure
        worked={collection}
        onLeaveOut={(ids) => {
          change({ isLeftOut: { ...form.isLeftOut, ...Object.fromEntries(ids.map((id) => [id, true])) } });
        }}
      />
      <CollectionNote {...part} preview={preview} />
    </div>
  );
}

export function CollectionDialog({ scope, carrier, onClose }: CarrierDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { money } = useWords();
  const collection = useCollectionForm(scope, carrier, onClose);
  const { preview, isReady, saving, record } = collection;
  const { isSaving } = saving;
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
