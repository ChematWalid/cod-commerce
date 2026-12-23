import type { TrackingStatus } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Badge, Button, useLocalFormat } from '@vendure/dashboard';
import type { ComponentProps, ReactNode } from 'react';
import { DOT_CLASSES, STATUS_STYLES } from '../model/statuses';

/** A button at the 44 px touch target. */
export function TapButton({ className = '', ...props }: ComponentProps<typeof Button>): ReactNode {
  return <Button className={typeof className === 'string' ? `min-h-11 ${className}` : className} {...props} />;
}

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

/** A date and time in the dashboard's language. */
export function When({ iso }: { readonly iso: string }): ReactNode {
  const { formatDate } = useLocalFormat();
  return <time dateTime={iso}>{formatDate(iso, { dateStyle: 'medium', timeStyle: 'short' })}</time>;
}

/** A named fact: its name above its value. */
export function Fact({ labelId, children }: { readonly labelId: string; readonly children: ReactNode }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid content-start gap-1">
      <dt className="text-muted-foreground text-xs">{i18n._(labelId)}</dt>
      <dd className="text-sm [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
