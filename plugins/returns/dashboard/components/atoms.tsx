import { useLingui } from '@lingui/react';
import { Button, useLocalFormat } from '@vendure/dashboard';
import type { ComponentProps, ReactNode } from 'react';

/** A button at the 44 px touch target. */
export function TapButton({ className = '', ...props }: ComponentProps<typeof Button>): ReactNode {
  return <Button className={typeof className === 'string' ? `min-h-11 ${className}` : className} {...props} />;
}

/** A day in the dashboard's language. */
export function Day({ iso }: { readonly iso: string }): ReactNode {
  const { formatDate } = useLocalFormat();
  return <time dateTime={iso}>{formatDate(iso, { dateStyle: 'medium' })}</time>;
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

/** A product's name; a variant deleted without one still reads as something. */
export function ProductName({ label }: { readonly label: string | null }): ReactNode {
  const { i18n } = useLingui();
  return <bdi className="[overflow-wrap:anywhere]">{label ?? i18n._('returns.item-unnamed')}</bdi>;
}
