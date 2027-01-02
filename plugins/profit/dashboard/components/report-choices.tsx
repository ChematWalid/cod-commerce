import {
  ChoiceField,
  DayRangeFields,
  ListToolbar,
  type StoreScope,
  TabBar,
  type UrlState,
  useArchivedStores,
  useBusinessStores,
} from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import {
  CUSTOM_DAYS,
  DAYS_CHOICES,
  type DaysChoice,
  daysChosen,
  type ReportSearch,
  withDays,
} from '../model/report-search';
import { storeChoicesOf } from '../model/store-choices';

const CHOICE_IDS: Readonly<Record<DaysChoice, string>> = {
  today: 'profit.days-today',
  'last-7-days': 'profit.days-last-7',
  'this-month': 'profit.days-this-month',
  'last-month': 'profit.days-last-month',
  custom: 'profit.days-custom',
};

interface ChoicesProps extends UrlState<ReportSearch> {
  readonly scope: StoreScope | null;
}

function StoreChoice({ scope, search, change }: ChoicesProps): ReactNode {
  const { i18n } = useLingui();
  const open = useBusinessStores();
  const archived = useArchivedStores(scope);
  const stores = storeChoicesOf({ open, archived }, (name) => i18n._('profit.store-archived', { name }));
  if (stores.length < 2 && search.store === undefined) return null;
  return (
    <ChoiceField
      label={i18n._('profit.store')}
      anyLabel={i18n._('profit.every-store')}
      value={search.store}
      choices={stores}
      onChange={(store) => {
        change({ store });
      }}
    />
  );
}

export function ReportChoices({ today, scope, search, change }: ChoicesProps & { readonly today: string }): ReactNode {
  const { i18n } = useLingui();
  const chosen = daysChosen(search);
  return (
    <div className="grid grid-cols-1 gap-3">
      <TabBar
        label={i18n._('profit.days')}
        tabs={DAYS_CHOICES.map((value) => ({ value, label: i18n._(CHOICE_IDS[value]) }))}
        shown={chosen}
        onShow={(choice = chosen) => {
          change(withDays(choice, search, today));
        }}
      />
      <ListToolbar>
        {chosen === CUSTOM_DAYS && (
          <DayRangeFields
            labels={{ from: i18n._('profit.from'), to: i18n._('profit.to') }}
            from={search.from}
            to={search.to}
            onChange={change}
          />
        )}
        <StoreChoice scope={scope} search={search} change={change} />
      </ListToolbar>
    </div>
  );
}
