import type { TrackingStatus } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Badge, useLocalFormat } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { DOT_CLASSES, STATUS_STYLES } from '../model/statuses';

/** The parcel's status: a dot of its colour and its words, so colour is never the only signal. */
export function StatusBadge({ status }: { readonly status: TrackingStatus }): ReactNode {
  const { i18n } = useLingui();
  const { labelId, tone } = STATUS_STYLES[status];
  return (
    <Badge variant="outline" className="h-auto gap-1 whitespace-normal text-start">
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${DOT_CLASSES[tone]}`} />
      {i18n._(labelId)}
    </Badge>
  );
}

/** A day (`YYYY-MM-DD`) in the dashboard's language. */
export function Day({ day }: { readonly day: string }): ReactNode {
  const { formatDate } = useLocalFormat();
  return <time dateTime={day}>{formatDate(`${day}T00:00:00Z`, { dateStyle: 'long', timeZone: 'UTC' })}</time>;
}

/** A date and time in the dashboard's language. */
export function When({ iso }: { readonly iso: string }): ReactNode {
  const { formatDate } = useLocalFormat();
  return <time dateTime={iso}>{formatDate(iso, { dateStyle: 'medium', timeStyle: 'short' })}</time>;
}
