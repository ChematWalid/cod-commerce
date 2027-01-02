import { SelectField, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { MANUAL_STOCK_REASONS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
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
import { Units } from './atoms';
import { NoteField } from './note-field';
import { WalletSwitch } from './wallet-switch';

const REASON_HINT_IDS: Readonly<Record<Exclude<ManualReason, 'received'>, string>> = {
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
  readonly receivedHintId: string;
  readonly onChange: (form: AdjustForm) => void;
}

interface ShelfNowProps {
  readonly form: AdjustForm;
  readonly onHand: number | undefined;
  readonly afterId?: string | undefined;
}

interface AdjustFieldsProps extends FieldsProps, ShelfNowProps {
  readonly price: number | null | undefined;
  readonly children?: ReactNode;
}

function ReasonFields({ form, receivedHintId, onChange }: FieldsProps): ReactNode {
  const { i18n } = useLingui();
  const directions = directionsOf(form.reason);
  const hintId = form.reason === 'received' ? receivedHintId : REASON_HINT_IDS[form.reason];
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
      <p className="text-muted-foreground text-sm">{i18n._(hintId)}</p>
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

function ShelfNow({ onHand, form, afterId = 'inventory.shelf-after' }: ShelfNowProps): ReactNode {
  const { i18n } = useLingui();
  const after = shelfAfter(onHand, form);
  if (onHand === undefined) return null;
  return (
    <p role="status" className="text-sm">
      {i18n._('inventory.shelf-now')} <Units count={onHand} />
      {after !== null && (
        <>
          {' · '}
          {i18n._(afterId)} <Units count={after} />
        </>
      )}
    </p>
  );
}

export function AdjustFields({ onHand, afterId, price, children, ...fields }: AdjustFieldsProps): ReactNode {
  const { form, onChange } = fields;
  return (
    <>
      <ReasonFields {...fields} />
      {children}
      <UnitsField {...fields} />
      <ShelfNow onHand={onHand} form={form} afterId={afterId} />
      {asksWhoPays(form, price) && (
        <WalletSwitch
          isOn={form.isFromWallet}
          onChange={(isFromWallet) => {
            onChange({ ...form, isFromWallet });
          }}
        />
      )}
      <NoteField
        note={form.note}
        onChange={(note) => {
          onChange({ ...form, note });
        }}
      />
    </>
  );
}
