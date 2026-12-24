import { type CarrierFieldView, carrierIdOf, NO_CARRIER } from '@cod/plugin-merchant-shell/shell-api';
import { FEE_GROUP_NAME_MAX } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { PRICING_NAME_TEST_ID } from '../constants';
import { CARRIERS_FAILED_MESSAGE_ID } from '../model/list-view';
import type { PricingForm } from '../model/pricing-form';
import { CarrierLabel } from './carrier-label';
import { FieldError, NumberField, SwitchField } from './form-fields';

export interface EditorCardProps {
  readonly form: PricingForm;
  readonly errors: ReadonlySet<string>;
  readonly disabled: boolean;
  readonly onChange: (change: Partial<PricingForm>) => void;
}

function NameField({ form, errors, disabled, onChange }: EditorCardProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="grid gap-1">
      <Label htmlFor={id}>{i18n._('delivery-pricing.field-name')}</Label>
      <Input
        id={id}
        data-testid={PRICING_NAME_TEST_ID}
        maxLength={FEE_GROUP_NAME_MAX}
        aria-invalid={errors.has('name')}
        disabled={disabled}
        value={form.name}
        onChange={(event) => {
          onChange({ name: event.target.value });
        }}
      />
      <FieldError shown={errors.has('name')} messageId="delivery-pricing.error-name" />
    </div>
  );
}

type SettingsCardProps = EditorCardProps & { readonly carriers: CarrierFieldView };

/** The option's carrier; it cannot be changed, and stays as saved, while there is no list to choose from. */
function CarrierField({ form, carriers, disabled, onChange }: SettingsCardProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  const options = carriers.kind === 'choose' ? carriers.options : [];
  return (
    <div className="grid gap-1">
      <Label htmlFor={id}>{i18n._('delivery-pricing.field-carrier')}</Label>
      <Select
        value={form.carrierId ?? NO_CARRIER}
        disabled={disabled || carriers.kind !== 'choose'}
        onValueChange={(next) => {
          if (next !== null) onChange({ carrierId: carrierIdOf(next) });
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue>
            <CarrierLabel carrierId={form.carrierId} carriers={carriers} />
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {[NO_CARRIER, ...options.map((option) => option.id)].map((value) => (
            <SelectItem key={value} value={value}>
              <CarrierLabel carrierId={carrierIdOf(value)} carriers={carriers} />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldError shown={carriers.kind === 'failed'} messageId={CARRIERS_FAILED_MESSAGE_ID} />
    </div>
  );
}

type OverweightField = 'overweightAllowanceKg' | 'overweightRate';

/** The label of each overweight number. */
const OVERWEIGHT_LABEL_IDS: Readonly<Record<OverweightField, string>> = {
  overweightAllowanceKg: 'delivery-pricing.field-allowance',
  overweightRate: 'delivery-pricing.field-rate',
};

function OverweightNumber(props: EditorCardProps & { readonly field: OverweightField }): ReactNode {
  const { i18n } = useLingui();
  const { field, errors } = props;
  return (
    <div className="grid gap-1">
      <NumberField
        label={i18n._(OVERWEIGHT_LABEL_IDS[field])}
        value={props.form[field]}
        invalid={errors.has(field)}
        disabled={props.disabled}
        onChange={(value) => {
          props.onChange({ [field]: value });
        }}
      />
      <FieldError shown={errors.has(field)} messageId="delivery-pricing.error-number" />
    </div>
  );
}

function OverweightFields(props: EditorCardProps): ReactNode {
  const { i18n } = useLingui();
  const { form, errors, disabled, onChange } = props;
  // A refused number stays shown even with the charge off: the save checks it either way.
  const shown = form.chargeOverweight || errors.has('overweightAllowanceKg') || errors.has('overweightRate');
  return (
    <div className="grid gap-3">
      <SwitchField
        label={i18n._('delivery-pricing.field-charge-overweight')}
        hint={i18n._('delivery-pricing.field-charge-overweight-hint')}
        checked={form.chargeOverweight}
        disabled={disabled}
        onChange={(chargeOverweight) => {
          onChange({ chargeOverweight });
        }}
      />
      {shown && (
        <div className="grid gap-3 sm:grid-cols-2">
          <OverweightNumber {...props} field="overweightAllowanceKg" />
          <OverweightNumber {...props} field="overweightRate" />
        </div>
      )}
    </div>
  );
}

/** Name, carrier and "Charge overweight to the customer" with its allowance and rate. */
export function SettingsCard({ carriers, ...props }: SettingsCardProps): ReactNode {
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <NameField {...props} />
        <CarrierField {...props} carriers={carriers} />
      </div>
      <OverweightFields {...props} />
    </div>
  );
}
