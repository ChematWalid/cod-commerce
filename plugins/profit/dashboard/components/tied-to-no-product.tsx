import { Fact, SignedMoney } from '@cod/plugin-merchant-shell/shell-api';
import type { TiedToNoProductView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { ReportSearch } from '../model/report-search';
import { linkTo } from '../model/view-search';
import { Apart } from './apart';
import { BELOW_ZERO } from './flow';
import { GoTo } from './go-to';
import { ProfitAmount } from './row-figures';

interface TiedProps {
  readonly tied: TiedToNoProductView;
  readonly isSpread: boolean;
  readonly search: ReportSearch;
}

const noteIdOf = ({ tied: { profit }, isSpread }: Pick<TiedProps, 'tied' | 'isSpread'>): string => {
  if (profit === undefined) return 'profit.tied-to-none-collected';
  return isSpread ? 'profit.tied-to-none-spread' : 'profit.tied-to-none-note';
};

export function TiedToNoProduct({ tied, isSpread, search }: TiedProps): ReactNode {
  const { i18n } = useLingui();
  const { collected, profit, incomplete = false } = tied;
  if (collected === 0 && (profit ?? 0) === 0 && !incomplete) return null;
  return (
    <Apart titleId="profit.tied-to-none" noteId={noteIdOf({ tied, isSpread })}>
      <dl className="grid grid-cols-2 gap-3">
        <Fact labelId="profit.group-collected">
          <SignedMoney amount={collected} words={BELOW_ZERO} />
        </Fact>
        {profit !== undefined && (
          <Fact labelId="profit.col-profit">
            <ProfitAmount amount={profit} isIncomplete={incomplete} />
          </Fact>
        )}
      </dl>
      <p className="text-muted-foreground text-sm">{i18n._('profit.adds-up')}</p>
      <div>
        <GoTo labelId="profit.see-report" place={linkTo('report', search)} />
      </div>
    </Apart>
  );
}
