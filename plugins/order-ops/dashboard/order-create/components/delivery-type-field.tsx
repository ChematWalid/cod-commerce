import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { DeliveryType } from '../model/form';

const CHOICES: readonly { readonly value: DeliveryType; readonly labelId: string }[] = [
  { value: 'home', labelId: 'order-ops.form-delivery-home' },
  { value: 'stopdesk', labelId: 'order-ops.form-delivery-stopdesk' },
];

interface DeliveryTypeFieldProps {
  readonly value: DeliveryType;
  readonly disabled: boolean;
  readonly onValue: (value: DeliveryType) => void;
}

/** Home delivery or the carrier's stop desk, as two radio cards (44 px, the checked one outlined and filled). */
export function DeliveryTypeField({ value, disabled, onValue }: DeliveryTypeFieldProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <fieldset className="grid gap-1.5" disabled={disabled}>
      <legend className="mb-1.5 text-sm leading-none font-medium">{i18n._('order-ops.form-delivery-type')}</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {CHOICES.map((choice) => (
          <label
            key={choice.value}
            className="border-input has-[:checked]:border-primary has-[:checked]:bg-accent has-[:focus-visible]:ring-ring/50 flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 has-[:focus-visible]:ring-[3px] has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50"
          >
            <input
              type="radio"
              name="order-form-delivery-type"
              className="accent-primary size-4"
              checked={value === choice.value}
              onChange={() => {
                onValue(choice.value);
              }}
            />
            <span className="text-sm">{i18n._(choice.labelId)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
