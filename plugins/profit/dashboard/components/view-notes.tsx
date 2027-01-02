import { permissionNameOf } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { ReportAccess } from '../model/access';
import type { ReportParams } from '../model/report-search';
import { AddBuyPrices } from './add-buy-prices';

function NeedsBuyPrices(): ReactNode {
  const { i18n } = useLingui();
  const permission = permissionNameOf('inventory.buy-prices', i18n.locale);
  return <p className="text-muted-foreground text-sm">{i18n._('profit.needs-buy-prices', { permission })}</p>;
}

function Incomplete({ access, params }: Pick<ViewNotesProps, 'access' | 'params'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-sm">{i18n._('profit.incomplete-profits')}</p>
      {access.addsBuyPrices && <AddBuyPrices params={params} />}
    </div>
  );
}

interface ViewNotesProps {
  readonly access: ReportAccess;
  readonly params: ReportParams;
  readonly showsProfit: boolean;
  readonly isIncomplete: boolean;
}

export function ViewNotes({ showsProfit, isIncomplete, ...asked }: ViewNotesProps): ReactNode {
  if (!showsProfit) return <NeedsBuyPrices />;
  return isIncomplete ? <Incomplete {...asked} /> : null;
}
