import { Modal, SelectField, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { INVENTORY_ROUTES, isolateName, MANUAL_STOCK_REASONS, STOCK_NOTE_MAX } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Label, Textarea } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { routeOf } from '../api';
import { DIALOG_TEST_ID } from '../constants';
import { useItemWrite } from '../hooks/use-item-write';
import { useLocationPick } from '../hooks/use-locations';
import { useRequestKey } from '../hooks/use-request-key';
import {
  adjustBodyOf,
  type AdjustForm,
  asksWhoPays,
  directionsOf,
  FIRST_ADJUST_FORM,
  type ManualReason,
  mayBeZero,
  shelfAfter,
  withReason,
} from '../model/adjust-form';
import { REASON_LABEL_IDS } from '../model/entry-view';
import { atLocation, shelfAt } from '../model/locations';
import type { Direction } from '../model/movements-search';
import { Problem, Units } from './atoms';
import type { ItemDialogProps } from './dialog-props';
import { LocationPickField } from './location-pick';
import { WalletSwitch } from './wallet-switch';

const REASON_HINT_IDS: Readonly<Record<ManualReason, string>> = {
  received: 'inventory.hint-received',
  correction: 'inventory.hint-correction',
  stock_count: 'inventory.hint-stock-count',
  damaged: 'inventory.hint-damaged',
  theft_or_loss: 'inventory.hint-theft-or-loss',
  promotion_or_gift: 'inventory.hint-promotion-or-gift',
};
const DIRECTION_LABEL_IDS: Readonly<Record<Direction, string>> = {
  in: 'inventory.adjust-in',
  out: 'inventory.adjust-out',
};

interface FieldsProps {
  readonly form: AdjustForm;
  readonly hasProblem: boolean;
  readonly onChange: (form: AdjustForm) => void;
}

function ReasonFields({ form, onChange }: FieldsProps): ReactNode {
  const { i18n } = useLingui();
  const directions = directionsOf(form.reason);
  return (
    <>
      <div className="flex flex-wrap gap-4">
        <SelectField
          label={i18n._('inventory.reason')}
          value={form.reason}
          choices={MANUAL_STOCK_REASONS.map((value) => ({ value, label: i18n._(REASON_LABEL_IDS[value]) }))}
          onChange={(value) => {
            onChange(withReason(form, MANUAL_STOCK_REASONS.find((reason) => reason === value) ?? form.reason));
          }}
        />
        <SelectField
          label={i18n._('inventory.direction')}
          value={form.direction}
          disabled={directions.length === 1}
          choices={directions.map((value) => ({ value, label: i18n._(DIRECTION_LABEL_IDS[value]) }))}
          onChange={(value) => {
            onChange({ ...form, direction: directions.find((direction) => direction === value) ?? form.direction });
          }}
        />
      </div>
      <p className="text-muted-foreground text-sm">{i18n._(REASON_HINT_IDS[form.reason])}</p>
    </>
  );
}

function NoteField({ form, onChange }: FieldsProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{i18n._('inventory.note')}</Label>
      <Textarea
        id={id}
        maxLength={STOCK_NOTE_MAX}
        value={form.note}
        onChange={(event) => {
          onChange({ ...form, note: event.target.value });
        }}
      />
    </div>
  );
}

function UnitsField({ form, hasProblem, onChange }: FieldsProps): ReactNode {
  const { i18n } = useLingui();
  const problemId = mayBeZero(form.reason) ? 'inventory.units-or-zero' : 'inventory.units-needed';
  return (
    <TextField
      label={i18n._('inventory.units')}
      errorId={hasProblem ? problemId : undefined}
      inputMode="numeric"
      autoComplete="off"
      dir="ltr"
      className="min-h-11"
      value={form.units}
      onChange={(event) => {
        onChange({ ...form, units: event.target.value });
      }}
    />
  );
}

function ShelfNow({ onHand, form }: { readonly onHand: number | undefined; readonly form: AdjustForm }): ReactNode {
  const { i18n } = useLingui();
  const after = shelfAfter(onHand, form);
  if (onHand === undefined) return null;
  return (
    <p role="status" className="text-sm">
      {i18n._('inventory.shelf-now')} <Units count={onHand} />
      {after !== null && (
        <>
          {' · '}
          {i18n._('inventory.shelf-after')} <Units count={after} />
        </>
      )}
    </p>
  );
}

function useAdjust({ scope, held, item, onClose }: ItemDialogProps) {
  const keyOf = useRequestKey();
  const [form, setForm] = useState(FIRST_ADJUST_FORM);
  const [isAsked, setIsAsked] = useState(false);
  const { save, isSaving, error } = useItemWrite(scope, 'inventory.adjusted', onClose);
  const places = useLocationPick(scope, held);
  const body = adjustBodyOf(form);
  const fields = { form, hasProblem: isAsked && body === null, onChange: setForm };
  const submit = (): void => {
    setIsAsked(true);
    if (body === null) return;
    const sent = atLocation(body, places.location);
    save({ path: routeOf(INVENTORY_ROUTES.adjust, item.id), body: sent, idempotencyKey: keyOf(sent) });
  };
  return { form, setForm, places, fields, submit, isSaving, error };
}

export function AdjustDialog(props: ItemDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { item, onClose } = props;
  const { form, setForm, places, fields, submit, isSaving, error } = useAdjust(props);
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('inventory.adjust-title', { name: isolateName(item.name) })}
      description={i18n._('inventory.adjust-body')}
      closeLabel={i18n._('inventory.cancel')}
      submit={{ label: i18n._('inventory.save'), pending: isSaving || places.isLoading, onSubmit: submit }}
      onClose={onClose}
    >
      <div className="grid gap-4">
        <LocationPickField {...places} />
        <ReasonFields {...fields} />
        <UnitsField {...fields} />
        <ShelfNow onHand={shelfAt(item, places.location)} form={form} />
        {asksWhoPays(form, item.price) && (
          <WalletSwitch
            isOn={form.isFromWallet}
            onChange={(isFromWallet) => {
              setForm({ ...form, isFromWallet });
            }}
          />
        )}
        <NoteField {...fields} />
        <Problem error={error} />
      </div>
    </Modal>
  );
}
