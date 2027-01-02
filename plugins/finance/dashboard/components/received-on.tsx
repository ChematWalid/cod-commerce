import { DateField } from '@cod/plugin-merchant-shell/shell-api';
import { BUSINESS_TIME_ZONE, dayOf } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { receivedAtOf } from '../model/collection-form';
import { Day } from './atoms';
import type { CollectionPartProps } from './collection-reasons';

export function ReceivedOnField({ form, onChange }: Pick<CollectionPartProps, 'form' | 'onChange'>): ReactNode {
  const { i18n } = useLingui();
  const [today] = useState(() => dayOf(new Date(), BUSINESS_TIME_ZONE));
  return (
    <DateField
      label={i18n._('finance.received-on')}
      value={form.receivedOn === '' ? today : form.receivedOn}
      max={today}
      onChange={(day = today) => {
        onChange({ receivedOn: day === today ? '' : day });
      }}
    />
  );
}

export function ReceivedEarlier({ day }: { readonly day: string }): ReactNode {
  const { i18n } = useLingui();
  if (day === '') return null;
  return (
    <p role="status" className="text-sm">
      {i18n._('finance.received-on')} <Day at={receivedAtOf(day)} />
    </p>
  );
}
