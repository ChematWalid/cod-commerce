import { ListPager } from '@cod/plugin-merchant-shell/shell-api';
import { CUSTOMERS_EXPORT_MAX, CUSTOMERS_PAGE_DEFAULT, formatAmount, type ImportFormat, isolateLtr } from '@cod/shared';
import { useLingui } from '@lingui/react';
import {
  Button,
  FullWidthPageBlock,
  Page,
  PageActionBar,
  ActionBarItem,
  PageLayout,
  PageTitle,
  toast,
} from '@vendure/dashboard';
import { type ReactNode, useDeferredValue, useState } from 'react';
import { customersExport } from '../api';
import { CustomerRows } from '../components/customer-rows';
import { ListFilters } from '../components/list-filters';
import { EmptyList, LoadError, LoadingRows } from '../components/list-states';
import { LIST_BLOCK_ID, LIST_PAGE_ID } from '../constants';
import { errorMessageIdOf } from '../model/errors';
import {
  activeFilterCount,
  filterParamsOf,
  INITIAL_LIST_STATE,
  type ListState,
  listParamsOf,
} from '../model/list-state';
import { useCustomers, useStores } from '../queries';

/** Saves `blob` as a file through a short-lived link. */
function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** Each export format's action label and saved file name. */
const EXPORTS = {
  csv: { labelId: 'customers.export', fileName: 'customers.csv' },
  xlsx: { labelId: 'customers.export-xlsx', fileName: 'customers.xlsx' },
} as const satisfies Record<ImportFormat, { readonly labelId: string; readonly fileName: string }>;

/** The export of what the filters show, as CSV or Excel; the server caps it and says so. */
function ExportButtons({ state }: { readonly state: ListState }): ReactNode {
  const { i18n } = useLingui();
  const [busy, setBusy] = useState(false);
  const run = async (format: ImportFormat): Promise<void> => {
    setBusy(true);
    try {
      const file = await customersExport({ ...filterParamsOf(state), format });
      download(file.blob, EXPORTS[format].fileName);
      if (file.truncated)
        toast.warning(
          i18n._('customers.export-truncated', { max: isolateLtr(formatAmount(CUSTOMERS_EXPORT_MAX, i18n.locale)) }),
        );
    } catch (error) {
      toast.error(i18n._(errorMessageIdOf(error)));
    } finally {
      setBusy(false);
    }
  };
  return (
    <PageActionBar>
      {(['csv', 'xlsx'] as const).map((format) => (
        <ActionBarItem key={format} itemId={`customers-export-${format}`}>
          <Button variant="outline" disabled={busy} aria-busy={busy} onClick={() => void run(format)}>
            {i18n._(EXPORTS[format].labelId)}
          </Button>
        </ActionBarItem>
      ))}
    </PageActionBar>
  );
}

/** The rows, or the state that stands for them: loading, error, empty. */
function ListBody({ state, onClear }: { readonly state: ListState; readonly onClear: () => void }): ReactNode {
  const query = useCustomers(listParamsOf(state));
  if (query.isPending) return <LoadingRows />;
  if (query.isError) return <LoadError error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data.items.length === 0) return <EmptyList narrowed={activeFilterCount(state) > 0} onClear={onClear} />;
  return <CustomerRows items={query.data.items} />;
}

/** The pager under the rows, from the page the server answered. */
function Pager({ state, onPage }: { readonly state: ListState; readonly onPage: (page: number) => void }): ReactNode {
  const { data } = useCustomers(listParamsOf(state));
  if (data === undefined) return null;
  return (
    <ListPager
      page={state.page}
      total={data.total}
      pageSize={CUSTOMERS_PAGE_DEFAULT}
      onPage={onPage}
      previousId="customers.previous"
      nextId="customers.next"
    />
  );
}

/** The customers of the business (the `orders.customers` leaf): tabs, filters, sort, search, export (D4702). */
export function CustomersPage(): ReactNode {
  const { i18n } = useLingui();
  const [state, setState] = useState<ListState>(INITIAL_LIST_STATE);
  const shown = useDeferredValue(state);
  const stores = useStores();
  const standingVisible = useCustomers(listParamsOf(shown)).data?.standingVisible ?? true;
  const change = (next: Partial<ListState>): void => {
    setState((current) => ({ ...current, page: 1, ...next }));
  };
  return (
    <Page pageId={LIST_PAGE_ID}>
      <PageTitle>{i18n._('customers.page-title')}</PageTitle>
      <ExportButtons state={state} />
      <PageLayout>
        <FullWidthPageBlock blockId={LIST_BLOCK_ID}>
          <div className="grid gap-4" aria-busy={shown !== state}>
            <ListFilters state={state} stores={stores} standingVisible={standingVisible} onChange={change} />
            <ListBody
              state={shown}
              onClear={() => {
                setState({ ...INITIAL_LIST_STATE, view: state.view });
              }}
            />
            <Pager
              state={shown}
              onPage={(page) => {
                setState((current) => ({ ...current, page }));
              }}
            />
          </div>
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}
