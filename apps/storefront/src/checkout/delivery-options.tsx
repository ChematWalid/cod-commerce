import { DELIVERY_TYPES, type DeliveryType } from '@cod/shared';
import type { ReactNode } from 'react';

/** The delivery choice's labels in the store's language. */
export interface DeliveryOptionsLabels {
  readonly deliveryType: string;
  readonly home: string;
  readonly desk: string;
}

export interface DeliveryOptionsProps {
  readonly selected: DeliveryType;
  /** Which types the chosen commune offers. */
  readonly open: Readonly<Record<DeliveryType, boolean>>;
  /** Each type's price as its cart quote answers it (D3301), formatted; none while unknown. */
  readonly prices: Readonly<Record<DeliveryType, string | null>>;
  readonly labels: DeliveryOptionsLabels;
  readonly onSelect: (type: DeliveryType) => void;
}

/** Home or desk delivery, each with the price its own quote gives; a type the commune does not offer is disabled. */
export function DeliveryOptions({ selected, open, prices, labels, onSelect }: DeliveryOptionsProps): ReactNode {
  return (
    <fieldset className="delivery-options" data-field="deliveryType">
      <legend>{labels.deliveryType}</legend>
      {DELIVERY_TYPES.map((type) => (
        <label key={type} data-delivery={type}>
          <input
            type="radio"
            name="deliveryType"
            value={type}
            checked={selected === type}
            disabled={!open[type]}
            onChange={() => {
              onSelect(type);
            }}
          />
          <span>{labels[type]}</span>
          {prices[type] === null ? null : <span className="delivery-price">{prices[type]}</span>}
        </label>
      ))}
    </fieldset>
  );
}
