import { Modal, type StoreScope, TextField, useRequestKey } from '@cod/plugin-merchant-shell/shell-api';
import { INVENTORY_ROUTES, isolateLtr, isolateName, type MissingKind, type MissingUnitsView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, type RefObject, useRef, useState } from 'react';
import { routeOf } from '../api';
import { DIALOG_TEST_ID } from '../constants';
import { useItemWrite } from '../hooks/use-item-write';
import { type LocationPick, useLocationPick } from '../hooks/use-locations';
import { pickedAmong } from '../model/locations';
import {
  asksLocation,
  FIRST_SETTLE_FORM,
  type OpenUnits,
  outcomesOf,
  settleBodyOf,
  settleErrorsOf,
  type SettleForm,
  shownUnitsOf,
  unitsToSettle,
} from '../model/settle-form';
import { Problem } from './atoms';
import { LocationPickField } from './location-pick';
import { NoteField } from './note-field';
import { OutcomeField } from './outcome-field';

const OPEN_IDS: Readonly<Record<MissingKind, string>> = {
  missing: 'inventory.open-missing',
  'written-off': 'inventory.open-written-off',
};

interface SettleFieldsProps {
  readonly form: SettleForm;
  readonly open: OpenUnits;
  readonly places: LocationPick;
  readonly isAsked: boolean;
  readonly onChange: (form: SettleForm) => void;
}

function SettleFields({ form, open, places, isAsked, onChange }: SettleFieldsProps): ReactNode {
  const { i18n } = useLingui();
  const errors = isAsked ? settleErrorsOf(form, open) : {};
  return (
    <>
      <p role="status" className="text-sm font-medium">
        {i18n._(OPEN_IDS[open.from], { count: open.units })}
      </p>
      <OutcomeField
        outcomes={outcomesOf(open.from)}
        value={form.outcome}
        errorId={errors.outcome}
        onChange={(outcome) => {
          onChange({ ...form, outcome });
        }}
      />
      <TextField
        label={i18n._('inventory.settle-units')}
        errorId={errors.units}
        inputMode="numeric"
        autoComplete="off"
        dir="ltr"
        className="min-h-11"
        value={shownUnitsOf(form, open)}
        onChange={(event) => {
          onChange({ ...form, units: event.target.value });
        }}
      />
      {asksLocation(form, open) && <LocationPickField {...places} unpickedId="inventory.location-origin" />}
      <NoteField
        note={form.note}
        onChange={(note) => {
          onChange({ ...form, note });
        }}
      />
    </>
  );
}

interface SettleDialogProps {
  readonly scope: StoreScope | null;
  readonly held: ReadonlySet<string>;
  readonly from: MissingKind;
  readonly opened: MissingUnitsView;
  readonly now: MissingUnitsView | undefined;
  readonly list: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
}

function useSettlement({ scope, held, from, opened, now, onClose }: SettleDialogProps) {
  const keyOf = useRequestKey();
  const [seen, setSeen] = useState(opened.units);
  const [form, setForm] = useState(FIRST_SETTLE_FORM);
  const [isAsked, setIsAsked] = useState(false);
  const places = useLocationPick(scope, held, pickedAmong);
  const isSettled = useRef(false);
  const { save, isSaving, error } = useItemWrite(scope, 'inventory.settled', () => {
    isSettled.current = true;
    onClose();
  });
  const units = unitsToSettle({ seen, listed: now?.units }, error);
  const open = units === undefined ? null : { from, units, isStoreArchived: opened.isStoreArchived };
  const submit = (): void => {
    setIsAsked(true);
    const settlement = open && settleBodyOf(form, open, places.location);
    if (settlement === null) return;
    const body = { ...settlement, storeId: opened.storeId };
    setSeen(body.seen);
    save({ path: routeOf(INVENTORY_ROUTES.settleMissing, opened.id), body, idempotencyKey: keyOf(body) });
  };
  return { open, form, setForm, places, isAsked, submit, isSaving, error, isSettled };
}

export function SettleDialog(props: SettleDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { opened, now, list, onClose } = props;
  const { open, form, setForm, places, isAsked, submit, isSaving, error, isSettled } = useSettlement(props);
  const number = opened.order?.orderNumber ?? null;
  const body =
    number === null
      ? i18n._('inventory.settle-body')
      : i18n._('inventory.settle-body-of-order', { number: isolateLtr(number) });
  const isRowLeaving = (): boolean => isSettled.current || now === undefined;
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('inventory.settle-title', { name: isolateName(opened.name) })}
      description={open === null ? <span role="alert">{i18n._('inventory.settle-gone')}</span> : body}
      closeLabel={i18n._(open === null ? 'inventory.close' : 'inventory.cancel')}
      {...(open !== null && {
        submit: { label: i18n._('inventory.settle-save'), pending: isSaving, onSubmit: submit },
      })}
      finalFocus={() => (isRowLeaving() ? (list.current ?? true) : true)}
      onClose={onClose}
    >
      {open !== null && (
        <div className="grid gap-4">
          <SettleFields {...{ form, open, places, isAsked }} onChange={setForm} />
          <Problem error={error} />
        </div>
      )}
    </Modal>
  );
}
