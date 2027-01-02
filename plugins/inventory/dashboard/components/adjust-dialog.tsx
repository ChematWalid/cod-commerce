import { ErrorText, Modal, SelectField, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, MANUAL_STOCK_REASONS, type Words } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { DIALOG_TEST_ID } from '../constants';
import { useAdjust } from '../hooks/use-adjust';
import {
  type AdjustForm,
  asksWhoPays,
  directionsOf,
  type ManualReason,
  mayBeZero,
  shelfAfter,
  withReason,
} from '../model/adjust-form';
import { REASON_LABEL_IDS } from '../model/entry-view';
import type { Direction } from '../model/movements-search';
import { Problem, Said, Units } from './atoms';
import { CountQuestions } from './count-questions';
import type { ItemDialogProps } from './dialog-props';
import { LocationPickField } from './location-pick';
import { NoteField } from './note-field';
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

interface ShelfNowProps {
  readonly onHand: number | undefined;
  readonly isCount: boolean;
  readonly form: AdjustForm;
}

function ShelfNow({ onHand, isCount, form }: ShelfNowProps): ReactNode {
  const { i18n } = useLingui();
  const after = shelfAfter(onHand, form);
  if (onHand === undefined) return null;
  return (
    <p role="status" className="text-sm">
      {i18n._('inventory.shelf-now')} <Units count={onHand} />
      {after !== null && (
        <>
          {' · '}
          {i18n._(isCount ? 'inventory.count-number' : 'inventory.shelf-after')} <Units count={after} />
        </>
      )}
    </p>
  );
}

interface RefusalProps {
  readonly error: unknown;
  readonly changed: Words | null;
}

function Refusal({ error, changed }: RefusalProps): ReactNode {
  if (changed === null) return <Problem error={error} />;
  return (
    <ErrorText>
      <Said words={changed} />
    </ErrorText>
  );
}

export function AdjustDialog(props: ItemDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { item, onClose } = props;
  const { form, setForm, places, fields, submit, isSaving, error, count, onHand, questions, changed } =
    useAdjust(props);
  const pending = isSaving || places.isUnready || count.isUnready;
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('inventory.adjust-title', { name: isolateName(item.name) })}
      description={i18n._('inventory.adjust-body')}
      closeLabel={i18n._('inventory.cancel')}
      submit={{ label: i18n._('inventory.save'), pending, onSubmit: submit }}
      onClose={onClose}
    >
      <div className="grid gap-4">
        <LocationPickField {...places} />
        <ReasonFields {...fields} />
        <CountQuestions {...questions} />
        <UnitsField {...fields} />
        <ShelfNow onHand={count.isUnready ? undefined : onHand} isCount={count.isCount} form={form} />
        {asksWhoPays(form, item.price) && (
          <WalletSwitch
            isOn={form.isFromWallet}
            onChange={(isFromWallet) => {
              setForm({ ...form, isFromWallet });
            }}
          />
        )}
        <NoteField
          note={form.note}
          onChange={(note) => {
            setForm({ ...form, note });
          }}
        />
        <Refusal error={error} changed={changed} />
      </div>
    </Modal>
  );
}
