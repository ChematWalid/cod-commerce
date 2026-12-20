import {
  ConfirmDeleteDialog,
  useActiveStore,
  useHeldPermissions,
  useStoreScope,
} from '@cod/plugin-merchant-shell/shell-api';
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
import { CUSTOMERS_PATH, DETAIL_BLOCK_ID, DETAIL_PAGE_ID, MANAGE_CUSTOMERS_KEY } from '../constants';
import { UNBLOCK_MESSAGE_IDS } from '../model/block-dialog';
import { nameOf } from '../model/view';
import { useCustomer, useCustomersWrite } from '../queries';

/** Whether the note is editable, from the grant on the active store; the server checks every write again. */
function useCanManage(): boolean {
  return useHeldPermissions(useStoreScope(useActiveStore())).has(MANAGE_CUSTOMERS_KEY);
}

/** The block flow: the dialogs' open state, the writes and the summary the block answered. */
function useBlocking(customerId: string) {
  const write = useCustomersWrite();
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<CustomerBlockView | null>(null);
  const [confirmingUnblock, setConfirmingUnblock] = useState(false);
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
    write.mutate(
      { kind: 'unblock', id: customerId },
      {
        onSettled: () => {
          setConfirmingUnblock(false);
        },
      },
    );
  };
  return {
    open,
    result,
    pending: write.isPending,
    start,
    close,
    block,
    unblock,
    confirmingUnblock,
    setConfirmingUnblock,
  };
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
  const canManage = useCanManage();
  const blocking = useBlocking(customer.id);
  return (
    <>
      <DetailHeader
        customer={customer}
        busy={blocking.pending}
        onBlock={blocking.start}
        onUnblock={() => {
          blocking.setConfirmingUnblock(true);
        }}
      />
      <KpiTiles kpis={customer.kpis} />
      <Records customer={customer} canManage={canManage} />
      <BlockDialog
        name={nameOf(customer.name) ?? customer.phone}
        open={blocking.open}
        ordersPlaced={customer.block?.ordersPlaced ?? 0}
        cancellable={customer.block?.cancellable ?? 0}
        pending={blocking.pending}
        result={blocking.result}
        onConfirm={blocking.block}
        onClose={blocking.close}
      />
      <ConfirmDeleteDialog
        item={blocking.confirmingUnblock ? customer : null}
        nameOf={(shown) => nameOf(shown.name) ?? shown.phone}
        messageIds={UNBLOCK_MESSAGE_IDS}
        pending={blocking.pending}
        onConfirm={blocking.unblock}
        onClose={() => {
          blocking.setConfirmingUnblock(false);
        }}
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
