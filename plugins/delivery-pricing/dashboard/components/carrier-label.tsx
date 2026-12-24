import type { CarrierFieldView } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { carrierLabelOf } from '../model/list-view';

// A company name keeps its own reading order on an Arabic screen (D5121).
const OWN_DIRECTION = { unicodeBidi: 'plaintext' } as const;

interface CarrierLabelProps {
  readonly carrierId: string | null;
  readonly carriers: CarrierFieldView;
}

/** The name of a pricing option's carrier, or what stands for it. */
export function CarrierLabel({ carrierId, carriers }: CarrierLabelProps): ReactNode {
  const { i18n } = useLingui();
  const label = carrierLabelOf(carrierId, carriers);
  if ('messageId' in label) return i18n._(label.messageId);
  return (
    <bdi className="[overflow-wrap:anywhere]" style={OWN_DIRECTION}>
      {label.name}
    </bdi>
  );
}
