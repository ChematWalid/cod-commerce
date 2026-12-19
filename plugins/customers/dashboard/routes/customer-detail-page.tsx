import { useActiveStore, useHeldPermissions, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { CustomerBlockView, CustomerDetailView, SpamBlockReason } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link, useParams } from '@tanstack/react-router';
import { FullWidthPageBlock, Page, PageLayout, PageTitle } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { BlockDialog } from '../components/block-dialog';
import { DetailHeader } from '../components/detail-header';
import { AddressesSection, ContactSection, NoteSection } from '../components/detail-side';
import { KpiTiles } from '../components/kpi-tiles';
import { LoadError, LoadingRows } from '../components/list-states';
import { OrdersTable } from '../components/orders-table';
import { CUSTOMERS_PATH, DETAIL_BLOCK_ID, DETAIL_PAGE_ID, MANAGE_CUSTOMERS_KEY, SPAM_MANAGE_KEY } from '../constants';
import { nameOf } from '../model/view';
import { useCustomer, useCustomersWrite } from '../queries';

/** What the caller may do here, from the grant on the active store; the server checks every write again. */
function useAbilities(): { readonly canManage: boolean; readonly canBan: boolean } {
  const held = useHeldPermissions(useStoreScope(useActiveStore()));
  const canManage = held.has(MANAGE_CUSTOMERS_KEY);
  return { canManage, canBan: canManage && held.has(SPAM_MANAGE_KEY) };
}

/** The block flow: the dialog's open state, the write and the summary it answered. */
function useBlocking(customerId: string) {
  const write = useCustomersWrite();
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<CustomerBlockView | null>(null);
  const close = (): void => {
    setOpen(false);
    setResult(null);
  };
  const start = (): void => {
    setResult(null);
    setOpen(true);
  };
  const block = (reason: SpamBlockReason, alsoCancelUnshipped: boolean): void => {
    write.mutate(
      { kind: 'block', id: customerId, body: { reason, alsoCancelUnshipped } },
      {
        onSuccess: (answer) => {
          setResult(answer as CustomerBlockView);
        },
      },
    );
  };
  const unblock = (): void => {
    write.mutate({ kind: 'unblock', id: customerId });
  };
  return { open, result, pending: write.isPending, start, close, block, unblock };
}

/** The customer's tables and side sections under the header and KPIs. */
function Records(props: { readonly customer: CustomerDetailView; readonly canManage: boolean }): ReactNode {
  const { i18n } = useLingui();
  const [ordersPage, setOrdersPage] = useState(1);
  const { customer } = props;
  const paged = useCustomer(customer.id, ordersPage).data ?? customer;
  return (
    <>
      <OrdersTable
        title={i18n._('customers.in-progress')}
        orders={customer.inProgress.items}
        total={customer.inProgress.total}
      />
      <OrdersTable
        title={i18n._('customers.all-orders')}
        orders={paged.orders.items}
        total={paged.orders.total}
        paging={{ page: ordersPage, onPage: setOrdersPage }}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <ContactSection customer={customer} />
        <AddressesSection addresses={customer.addresses} />
        <NoteSection
          key={customer.internalNote}
          id={customer.id}
          note={customer.internalNote}
          canManage={props.canManage}
        />
      </div>
    </>
  );
}

/** The loaded customer: header, KPIs, records and the block dialog. */
function CustomerBody({ customer }: { readonly customer: CustomerDetailView }): ReactNode {
  const { canManage, canBan } = useAbilities();
  const blocking = useBlocking(customer.id);
  return (
    <>
      <DetailHeader
        customer={customer}
        canBlock={canBan}
        canUnblock={canBan}
        busy={blocking.pending}
        onBlock={blocking.start}
        onUnblock={blocking.unblock}
      />
      <KpiTiles kpis={customer.kpis} />
      <Records customer={customer} canManage={canManage} />
      <BlockDialog
        name={nameOf(customer.name) ?? customer.phone}
        open={blocking.open}
        ordersPlaced={customer.block.ordersPlaced}
        cancellable={customer.block.cancellable}
        pending={blocking.pending}
        result={blocking.result}
        onConfirm={blocking.block}
        onClose={blocking.close}
      />
    </>
  );
}

/** One customer (`/cod-orders/customers/$customerId`): header, KPIs, orders, contact, addresses, note, block. */
export function CustomerDetailPage(): ReactNode {
  const { i18n } = useLingui();
  const params: { readonly customerId?: string } = useParams({ strict: false });
  const query = useCustomer(params.customerId ?? '', 1);
  const customer = query.data;
  const title = customer === undefined ? i18n._('customers.page-title') : (nameOf(customer.name) ?? customer.phone);
  return (
    <Page pageId={DETAIL_PAGE_ID}>
      <PageTitle>{title}</PageTitle>
      <PageLayout>
        <FullWidthPageBlock blockId={DETAIL_BLOCK_ID}>
          <div className="grid gap-6">
            <Link to={CUSTOMERS_PATH} className="inline-flex min-h-11 w-fit items-center text-sm hover:underline">
              {i18n._('customers.back')}
            </Link>
            {query.isPending && <LoadingRows />}
            {query.isError && <LoadError error={query.error} onRetry={() => void query.refetch()} />}
            {customer !== undefined && <CustomerBody customer={customer} />}
          </div>
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}
