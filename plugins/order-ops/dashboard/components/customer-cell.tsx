import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Badge } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { OrderRowView } from '../model/order-row-view';

/** "Partly accepted", "Banned", "Returning · N" and "Duplicate", only when they hold: the ordinary order carries no flag. */
function ExceptionChips({ row }: { readonly row: OrderRowView }): ReactNode {
  const { i18n } = useLingui();
  if (row.returning === null && !row.isDuplicate && !row.isBanned && !row.isPartlyAccepted) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {row.isPartlyAccepted && <Badge variant="outline">{i18n._('order-ops.chip-partly-accepted')}</Badge>}
      {row.isBanned && <Badge variant="destructive">{i18n._('order-ops.chip-banned')}</Badge>}
      {row.returning !== null && (
        <Badge variant="outline">{i18n._('order-ops.chip-returning', { count: row.returning })}</Badge>
      )}
      {row.isDuplicate && <Badge variant="outline">{i18n._('order-ops.chip-duplicate')}</Badge>}
    </div>
  );
}

/** Who and where: the name, the phone as a call link, the commune and wilaya, then the exception chips. */
export function CustomerCell({ row }: { readonly row: OrderRowView }): ReactNode {
  const { i18n } = useLingui();
  const place =
    row.commune === null ? row.wilaya : i18n._('order-ops.place', { commune: row.commune, wilaya: row.wilaya });
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium [overflow-wrap:anywhere]">
        <bdi>{row.customerName}</bdi>
      </span>
      <a
        href={row.telHref}
        className="text-muted-foreground inline-flex min-h-6 items-center text-xs underline-offset-2 hover:underline"
      >
        <LtrRun>{row.phone}</LtrRun>
      </a>
      <span className="text-muted-foreground text-xs [overflow-wrap:anywhere]">{place}</span>
      <ExceptionChips row={row} />
    </div>
  );
}
