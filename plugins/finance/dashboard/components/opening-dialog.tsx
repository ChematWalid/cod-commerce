import { DateField, Fact, Modal, CountText } from '@cod/plugin-merchant-shell/shell-api';
import { BUSINESS_TIME_ZONE, dayOf, FINANCE_ROUTES, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { DIALOG_TEST_ID } from '../constants';
import { useHeldOrders } from '../hooks/use-held-orders';
import { useSave } from '../hooks/use-save';
import { isOrderLeftOut, leftOutIdsOf } from '../model/collection-form';
import { CARRIER_CHARGES, Money, Problem, SignedMoney } from './atoms';
import type { CarrierDialogProps } from './collection-dialog';
import { NoteField } from './entry-fields';
import { OrderTicks } from './held-order-picker';
import { UnknownEnds } from './unknown-ends';

const NOBODY_LEFT_OUT: Readonly<Record<string, boolean>> = {};

function useOpening({ scope, carrier, onClose }: CarrierDialogProps) {
  const { carrierAccountId } = carrier;
  const [today] = useState(() => dayOf(new Date(), BUSINESS_TIME_ZONE));
  const [day, setDay] = useState(today);
  const [note, setNote] = useState('');
  const [isAsked, setIsAsked] = useState(false);
  const [chosen, setChosen] = useState(NOBODY_LEFT_OUT);
  const held = useHeldOrders(scope, {
    carrierAccountId,
    disputedCount: carrier.disputed.orderCount,
    deliveredBefore: day,
  });
  const saving = useSave(scope, { saved: { id: 'finance.opening-saved' }, onSaved: onClose });
  const isNoteMissing = note.trim() === '';
  const save = (): void => {
    setIsAsked(true);
    if (isNoteMissing || held.first === undefined) return;
    const { heldKey } = held.first;
    const leaveOutOrderIds = leftOutIdsOf(held.orders, chosen);
    const body = {
      deliveryAgentId: carrierAccountId,
      deliveredBefore: day,
      heldKey,
      leaveOutOrderIds,
      note: note.trim(),
    };
    saving.save({ path: FINANCE_ROUTES.openingBalance, body });
  };
  const leave = (ids: readonly string[], isLeft: boolean): void => {
    setChosen({ ...chosen, ...Object.fromEntries(ids.map((id) => [id, isLeft])) });
  };
  const noteProblem = isAsked && isNoteMissing ? 'finance.note-needed' : undefined;
  return { today, day, setDay, note, setNote, noteProblem, chosen, leave, held, save, saving };
}

function OpeningFigures({ first }: Pick<ReturnType<typeof useHeldOrders>, 'first'>): ReactNode {
  if (first === undefined) return null;
  return (
    <dl className="bg-card grid grid-cols-2 gap-3 rounded-lg border p-3">
      <Fact labelId="finance.held-before-day">
        <Money amount={first.amount} />
      </Fact>
      <Fact labelId="finance.orders">
        <CountText count={first.orderCount} />
      </Fact>
      <Fact labelId="finance.charges-before-day">
        <SignedMoney amount={first.charges} words={CARRIER_CHARGES} />
      </Fact>
    </dl>
  );
}

function OpeningFields({ opening }: { readonly opening: ReturnType<typeof useOpening> }): ReactNode {
  const { i18n } = useLingui();
  const { today, day, setDay, note, setNote, noteProblem, chosen, leave, held, saving } = opening;
  return (
    <div className="grid grid-cols-1 gap-4">
      <DateField
        label={i18n._('finance.opening-day')}
        value={day}
        max={today}
        onChange={(next) => {
          setDay(next ?? today);
        }}
      />
      <OpeningFigures first={held.first} />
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
      <Problem error={saving.error} />
      <UnknownEnds
        error={saving.error}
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
  const { held, saving, save } = opening;
  const { isSaving } = saving;
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('finance.opening-of', { name: isolateName(props.carrier.name) })}
      description={i18n._('finance.opening-body')}
      closeLabel={i18n._('finance.cancel')}
      submit={{
        ...{ label: i18n._('finance.opening-save'), onSubmit: save },
        ...{ pending: isSaving || !held.isReady, background: !isSaving },
      }}
      onClose={props.onClose}
    >
      <OpeningFields opening={opening} />
    </Modal>
  );
}
