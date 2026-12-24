import {
  AssigneeField,
  ChoiceField,
  CommitField,
  FilterSheet,
  type StoreScope,
} from '@cod/plugin-merchant-shell/shell-api';
import { ORDER_DELIVERY_TYPES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { FILTER_PANEL_TEST_ID, MORE_FILTERS_TEST_ID } from '../constants';
import type { ChangeSearch } from '../hooks/use-tracking-search';
import { useWilayaChoices } from '../hooks/use-place-names';
import { DELIVERY_TYPE_LABEL_IDS, STATUS_STYLES } from '../model/statuses';
import { panelFilterCount, statusChoicesOf, type TrackingSearch } from '../model/tracking-search';

interface PanelProps {
  readonly scope: StoreScope | null;
  readonly search: TrackingSearch;
  readonly change: ChangeSearch;
}

/** The stages of the open tab; nothing on a tab that is one stage already. */
function StageField({ search, change }: PanelProps): ReactNode {
  const { i18n } = useLingui();
  const statuses = statusChoicesOf(search.view);
  if (statuses.length === 0) return null;
  return (
    <ChoiceField
      label={i18n._('tracking.filter-status')}
      anyLabel={i18n._('tracking.any')}
      value={search.status}
      choices={statuses.map((value) => ({ value, label: i18n._(STATUS_STYLES[value].labelId) }))}
      onChange={(status) => {
        change({ status });
      }}
    />
  );
}

function PlaceFields({ search, change }: PanelProps): ReactNode {
  const { i18n } = useLingui();
  const wilayas = useWilayaChoices();
  const any = i18n._('tracking.any');
  return (
    <>
      <ChoiceField
        label={i18n._('tracking.filter-wilaya')}
        anyLabel={any}
        value={search.wilayaCodes}
        choices={wilayas.choices}
        disabled={wilayas.pending}
        onChange={(wilayaCodes) => {
          change({ wilayaCodes });
        }}
      />
      <ChoiceField
        label={i18n._('tracking.filter-delivery')}
        anyLabel={any}
        value={search.deliveryType}
        choices={ORDER_DELIVERY_TYPES.map((value) => ({
          value,
          label: i18n._(DELIVERY_TYPE_LABEL_IDS[value] ?? value),
        }))}
        onChange={(deliveryType) => {
          change({ deliveryType });
        }}
      />
    </>
  );
}

function HandlingFields({ scope, search, change }: PanelProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <AssigneeField
        scope={scope}
        labels={{
          field: i18n._('tracking.filter-assignee'),
          any: i18n._('tracking.any'),
          me: i18n._('tracking.assignee-me'),
          none: i18n._('tracking.assignee-none'),
        }}
        value={search.assignee}
        onChange={(assignee) => {
          change({ assignee });
        }}
      />
      <CommitField
        label={i18n._('tracking.filter-items-min')}
        type="number"
        value={search.itemCountMin}
        onCommit={(itemCountMin) => {
          change({ itemCountMin });
        }}
      />
      <CommitField
        label={i18n._('tracking.filter-items-max')}
        type="number"
        value={search.itemCountMax}
        onCommit={(itemCountMax) => {
          change({ itemCountMax });
        }}
      />
    </>
  );
}

/** The order's own filters and the stage, in the side panel the orders list uses. */
export function MoreFilters(props: PanelProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <FilterSheet
      label={i18n._('tracking.more-filters')}
      hint={i18n._('tracking.more-filters-hint')}
      doneLabel={i18n._('tracking.filters-done')}
      count={panelFilterCount(props.search)}
      triggerTestId={MORE_FILTERS_TEST_ID}
      panelTestId={FILTER_PANEL_TEST_ID}
      triggerClassName="min-h-11"
    >
      <StageField {...props} />
      <PlaceFields {...props} />
      <HandlingFields {...props} />
    </FilterSheet>
  );
}
