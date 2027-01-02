import { permissionNameOf } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { ReportAccess } from '../model/access';
import { AddBuyPrices } from './add-buy-prices';

function NeedsBuyPrices(): ReactNode {
  const { i18n } = useLingui();
  const permission = permissionNameOf('inventory.buy-prices', i18n.locale);
  return <p className="text-muted-foreground text-sm">{i18n._('profit.needs-buy-prices', { permission })}</p>;
}

function Incomplete({ access }: { readonly access: ReportAccess }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-sm">{i18n._('profit.incomplete-profits')}</p>
      {access.addsBuyPrices && <AddBuyPrices />}
    </div>
  );
}

interface ViewNotesProps {
  readonly access: ReportAccess;
  readonly showsProfit: boolean;
  readonly isIncomplete: boolean;
}

export function ViewNotes({ access, showsProfit, isIncomplete }: ViewNotesProps): ReactNode {
  if (!showsProfit) return <NeedsBuyPrices />;
  return isIncomplete ? <Incomplete access={access} /> : null;
}
