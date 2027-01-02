import { PanelFrame } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { COST_HISTORY_TEST_ID } from '../../constants';
import { keepFocusOnPage } from '../../focus';
import { allCostsOf } from '../model/costs-search';
import { BookedEntries, useBooked } from './booked-list';
import type { CostsTabProps } from './tab-props';

export function CostHistory(props: CostsTabProps & { readonly costId: string }): ReactNode {
  const { i18n } = useLingui();
  const { scope, search, costId, change } = props;
  const costName = useBooked(scope, search).data?.pages[0]?.costName ?? null;
  return (
    <PanelFrame
      testId={COST_HISTORY_TEST_ID}
      backId="finance.all-costs"
      title={
        costName === null
          ? i18n._('finance.cost-history')
          : i18n._('finance.cost-history-of', { name: isolateName(costName) })
      }
      hint={null}
      step={costId}
      onBack={() => {
        change(allCostsOf(search));
        keepFocusOnPage();
      }}
    >
      <BookedEntries {...props} emptyId="finance.cost-history-empty" />
    </PanelFrame>
  );
}
