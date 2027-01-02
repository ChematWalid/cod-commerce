import { Section, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { BookedList } from './booked-list';
import { CostDialog } from './cost-dialog';
import { CostHistory } from './cost-history';
import { CostList } from './cost-list';
import type { CostsTabProps } from './tab-props';

export function CostsTabContent(props: CostsTabProps): ReactNode {
  const { i18n } = useLingui();
  const { scope, access, search, change } = props;
  const add = access.addsCosts && (
    <TapButton
      onClick={() => {
        change({ add: 'cost' });
      }}
    >
      {i18n._('finance.add-cost')}
    </TapButton>
  );
  if (access.seesCosts && search.cost !== undefined) return <CostHistory {...props} costId={search.cost} />;
  return (
    <>
      <Section titleId="finance.tab-costs" actions={add}>
        {access.seesCosts && <CostList {...props} />}
      </Section>
      {access.seesCosts && <BookedList {...props} />}
      {access.addsCosts && search.add === 'cost' && (
        <CostDialog
          scope={scope}
          access={access}
          onClose={() => {
            change({ add: undefined }, { replace: true });
          }}
        />
      )}
    </>
  );
}
