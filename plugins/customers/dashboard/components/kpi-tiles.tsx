import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import type { CustomerKpis } from '@cod/shared';
import { formatAmount, formatDzdAmount, isolateLtr } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { dayOf } from '../model/view';

function Tile(props: { readonly label: string; readonly value: ReactNode; readonly note?: ReactNode }): ReactNode {
  return (
    <div className="bg-card grid gap-1 rounded-lg border p-4">
      <dt className="text-muted-foreground text-sm">{props.label}</dt>
      <dd className="text-xl font-semibold">{props.value}</dd>
      {props.note !== undefined && <dd className="text-muted-foreground text-xs">{props.note}</dd>}
    </div>
  );
}

/** Orders (N in progress), Delivered (x of y, % of finished), Returned (last on), Spent: all computed by the API. */
export function KpiTiles({ kpis }: { readonly kpis: CustomerKpis }): ReactNode {
  const { i18n } = useLingui();
  const { locale } = i18n;
  const { orders, delivered, returned } = kpis;
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile
        label={i18n._('customers.kpi-orders')}
        value={<LtrRun>{formatAmount(orders.count, locale)}</LtrRun>}
        note={i18n._('customers.kpi-in-progress', { count: orders.inProgress })}
      />
      <Tile
        label={i18n._('customers.kpi-delivered')}
        value={<LtrRun>{formatAmount(delivered.count, locale)}</LtrRun>}
        note={
          delivered.percent === null
            ? i18n._('customers.kpi-none-finished')
            : i18n._('customers.kpi-delivered-of', {
                count: isolateLtr(delivered.of),
                percent: isolateLtr(delivered.percent),
              })
        }
      />
      <Tile
        label={i18n._('customers.kpi-returned')}
        value={<LtrRun>{formatAmount(returned.count, locale)}</LtrRun>}
        note={
          returned.lastAt === null
            ? undefined
            : i18n._('customers.kpi-returned-last', { date: dayOf(returned.lastAt, locale) })
        }
      />
      <Tile
        label={i18n._('customers.kpi-spent')}
        value={<LtrRun>{formatDzdAmount(kpis.spent, locale)}</LtrRun>}
        note={i18n._('customers.kpi-spent-note')}
      />
    </dl>
  );
}
