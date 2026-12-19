import { useLingui } from '@lingui/react';
import { Checkbox } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ORDER_SELECT_PAGE_TEST_ID, ORDER_SELECT_TEST_ID } from '../constants';
import type { OrderRowView } from '../model/order-row-view';
import type { PageSelectionState } from '../model/order-selection';
import type { RowSlots } from './order-rows';

/** A 16 px box with a 32 px hit area (the extra is a pseudo-element, so the layout does not grow). */
const HIT_AREA = 'relative after:absolute after:-inset-2';

/** What the list needs to tick orders: the ticked ids and how to change them. */
export interface RowSelection {
  readonly ids: ReadonlySet<string>;
  readonly pageState: PageSelectionState;
  readonly onToggle: (id: string, on: boolean) => void;
  readonly onTogglePage: (on: boolean) => void;
}

/** The header checkbox: ticks or unticks every order of the page shown. */
export function SelectPageBox({ selection }: { readonly selection: RowSelection }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Checkbox
      className={HIT_AREA}
      data-testid={ORDER_SELECT_PAGE_TEST_ID}
      aria-label={i18n._('order-ops.select-page')}
      checked={selection.pageState === 'all'}
      indeterminate={selection.pageState === 'some'}
      onCheckedChange={(on) => {
        selection.onTogglePage(on);
      }}
    />
  );
}

/** The checkbox of one order, named by its number (or its buyer when it has none yet). */
export function SelectOrderBox({
  row,
  selection,
}: {
  readonly row: OrderRowView;
  readonly selection: RowSelection;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <Checkbox
      className={HIT_AREA}
      data-testid={ORDER_SELECT_TEST_ID}
      aria-label={i18n._('order-ops.select-order', { name: row.number ?? row.customerName })}
      checked={selection.ids.has(row.id)}
      onCheckedChange={(on) => {
        selection.onToggle(row.id, on);
      }}
    />
  );
}

/** The list's selection column: the header's select-all and each row's box. */
export const selectSlotOf = (selection: RowSelection): NonNullable<RowSlots['select']> => ({
  header: <SelectPageBox selection={selection} />,
  cell: (row) => <SelectOrderBox row={row} selection={selection} />,
});
