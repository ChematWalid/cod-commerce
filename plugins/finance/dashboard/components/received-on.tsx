import { DateField } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { receivedAtOf } from '../model/collection-form';
import { Day } from './atoms';
import type { CollectionPartProps } from './collection-reasons';

interface ReceivedOnProps extends Pick<CollectionPartProps, 'form' | 'onChange'> {
  readonly today: string;
}

export function ReceivedOnField({ form, today, onChange }: ReceivedOnProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <DateField
      label={i18n._('finance.received-on')}
      value={form.receivedOn}
      max={today}
      onChange={(receivedOn = today) => {
        onChange({ receivedOn });
      }}
    />
  );
}

interface ReceivedEarlierProps {
  readonly day: string;
  readonly openedOn: string;
}

export function ReceivedEarlier({ day, openedOn }: ReceivedEarlierProps): ReactNode {
  const { i18n } = useLingui();
  if (day === openedOn) return null;
  return (
    <p role="status" className="text-sm">
      {i18n._('finance.received-on')} <Day at={receivedAtOf(day)} />
    </p>
  );
}
