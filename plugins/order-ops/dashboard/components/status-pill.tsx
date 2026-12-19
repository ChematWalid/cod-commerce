import { useLingui } from '@lingui/react';
import { Badge, useLocalFormat } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { COLOR_SWATCH_CLASSES } from '../model/colors';
import type { OrderRowView } from '../model/order-row-view';

/**
 * The row's state: a dot of its colour and its name, always printed, so colour is never the only signal. A custom
 * status replaces the built-in label. A scheduled order names its callback under the pill.
 */
export function StatusPill({ row }: { readonly row: OrderRowView }): ReactNode {
  const { i18n } = useLingui();
  const { formatDate } = useLocalFormat();
  const { labelId, customName, color } = row.status;
  return (
    <div className="grid justify-items-start gap-1">
      <Badge variant="outline" className="gap-1 whitespace-normal text-start">
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${COLOR_SWATCH_CLASSES[color]}`} />
        {customName ?? (labelId === null ? '' : i18n._(labelId))}
      </Badge>
      {row.callbackAt !== null && (
        <span className="text-muted-foreground text-xs">
          {i18n._('order-ops.callback-at', {
            date: formatDate(row.callbackAt, { dateStyle: 'medium', timeStyle: 'short' }),
          })}
        </span>
      )}
    </div>
  );
}
