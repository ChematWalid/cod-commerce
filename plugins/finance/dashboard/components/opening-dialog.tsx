import { DateField, Fact, Modal, CountText, Money, SignedMoney } from '@cod/plugin-merchant-shell/shell-api';
import { BUSINESS_TIME_ZONE, type CollectionPreviewView, dayOf, FINANCE_ROUTES, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { DIALOG_TEST_ID } from '../constants';
import { useWorkedOut } from '../hooks/use-worked-out';
import { isOrderLeftOut, leftOutIdsOf } from '../model/collection-form';
import { CARRIER_CHARGES } from './atoms';
import type { CarrierDialogProps } from './collection-dialog';
import { HeldChanged, WorkingOut } from './collection-summary';
import { NoteField } from './entry-fields';
import { OrderTicks } from './held-order-picker';
import { WorkedOutFailure } from './worked-out-failure';

const NOBODY_LEFT_OUT: Readonly<Record<string, boolean>> = {};

function useOpening({ scope, carrier, onClose }: CarrierDialogProps) {
  const [today] = useState(() => dayOf(new Date(), BUSINESS_TIME_ZONE));
  const [day, setDay] = useState(today);
  const [note, setNote] = useState('');
  const [isAsked, setIsAsked] = useState(false);
  const [chosen, setChosen] = useState(NOBODY_LEFT_OUT);
  const { draft, ...worked } = useWorkedOut(scope, carrier, {
    ...{ deliveredBefore: day, isValid: true, saved: { id: 'finance.opening-saved' }, onSaved: onClose },
    draftOf: ({ carrierAccountId, heldKey, orders }) => ({
      ...{ deliveryAgentId: carrierAccountId, heldKey, deliveredBefore: day },
      leaveOutOrderIds: leftOutIdsOf(orders, chosen),
    }),
  });
  const { saving, isReady } = worked;
  const isNoteMissing = note.trim() === '';
  const save = (): void => {
    setIsAsked(true);
    if (isNoteMissing || !isReady) return;
    saving.save({ path: FINANCE_ROUTES.openingBalance, body: { ...draft, note: note.trim() } });
  };
  const leave = (ids: readonly string[], isLeft: boolean): void => {
    setChosen({ ...chosen, ...Object.fromEntries(ids.map((id) => [id, isLeft])) });
    saving.forgetError();
  };
  const show = (next: string): void => {
    setDay(next);
    saving.forgetError();
  };
  const noteProblem = isAsked && isNoteMissing ? 'finance.note-needed' : undefined;
  return { ...worked, today, day, show, note, setNote, noteProblem, chosen, leave, save };
}

function OpeningFigures({ preview }: { readonly preview: CollectionPreviewView | undefined }): ReactNode {
  if (preview === undefined) return null;
  return (
    <dl className="bg-card grid grid-cols-2 gap-3 rounded-lg border p-3">
      <Fact labelId="finance.cash-covered">
        <Money amount={preview.coveredAmount} />
      </Fact>
      <Fact labelId="finance.orders-title">
        <CountText count={preview.orderCount} />
      </Fact>
      <Fact labelId="finance.charges-before-day">
        <SignedMoney amount={preview.charges} words={CARRIER_CHARGES} />
      </Fact>
    </dl>
  );
}

function OpeningFields({ opening }: { readonly opening: ReturnType<typeof useOpening> }): ReactNode {
  const { i18n } = useLingui();
  const { today, day, show, note, setNote, noteProblem, chosen, leave, held, figures, preview } = opening;
  return (
    <div className="grid grid-cols-1 gap-4">
      <HeldChanged held={figures.changed} />
      <DateField
        label={i18n._('finance.opening-day')}
        value={day}
        max={today}
        onChange={(next) => {
          show(next ?? today);
        }}
      />
      <WorkingOut isShown={opening.isWorkingOut} />
      <OpeningFigures preview={preview} />
      <OrderTicks
        legendId="finance.orders-in-it"
        hintId="finance.opening-orders-hint"
        held={held}
        orders={held.orders}
        isTicked={(order) => !isOrderLeftOut(order, chosen)}
        onTick={({ id }, isTicked) => {
          leave([id], !isTicked);
        }}
      />
      <NoteField note={note} isNeeded problemId={noteProblem} onChange={setNote} />
      <WorkedOutFailure
        worked={opening}
        onLeaveOut={(ids) => {
          leave(ids, true);
        }}
      />
    </div>
  );
}

export function OpeningDialog(props: CarrierDialogProps): ReactNode {
  const { i18n } = useLingui();
  const opening = useOpening(props);
  const { isReady, saving, save } = opening;
  const { isSaving } = saving;
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('finance.opening-of', { name: isolateName(props.carrier.name) })}
      description={i18n._('finance.opening-body')}
      closeLabel={i18n._('finance.cancel')}
      submit={{
        ...{ label: i18n._('finance.opening-save'), onSubmit: save },
        ...{ pending: isSaving || !isReady, background: !isSaving },
      }}
      onClose={props.onClose}
    >
      <OpeningFields opening={opening} />
    </Modal>
  );
}
