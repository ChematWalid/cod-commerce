import { DispatchDialogSlot, LtrRun, type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { idSchema, ORDER_DETAIL_TEST_ID } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useQueryClient } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { Button, EmptyState, FullWidthPageBlock, Page, PageLayout, PageTitle, Skeleton } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { DISPATCH_KEY, ORDER_OPS_QUERY_KEY, SETTLE_DOUBT_KEY } from '../../constants';
import { ConfirmWarningDialog } from '../../components/confirm-warning-dialog';
import { OrderDialogs } from '../components/order-dialogs';
import {
  ORDER_DETAIL_BLOCK_IDS as BLOCKS,
  ORDER_DETAIL_ERROR_TEST_ID,
  ORDER_DETAIL_NOT_FOUND_TEST_ID,
  ORDER_DETAIL_PAGE_ID,
} from '../constants';
import type { OrderDetailDto } from '../dto';
import { useBanDialog } from '../hooks/use-ban-dialog';
import { useOrderCommands } from '../hooks/use-order-commands';
import { useOrderStore } from '../hooks/use-order-store';
import { usePageDialog } from '../hooks/use-page-dialog';
import { codeOf } from '../../model/api-error';
import { orderBlocks } from './order-blocks';
import { useCustomFieldDefinitions, useOrderDetail } from '../queries';

const NOT_FOUND_CODE = 'order-ops.order-not-found';
const ORDER_ID_PARAM = 'orderId';

/** The page's frame in every state, so the route always has its marker and title. */
function Frame({
  orderNumber,
  children,
}: {
  readonly orderNumber: string | null;
  readonly children: ReactNode;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <div data-testid={ORDER_DETAIL_TEST_ID} className="contents">
      <Page pageId={ORDER_DETAIL_PAGE_ID}>
        <PageTitle>
          {i18n._('order-ops.detail-title')}
          {orderNumber !== null && (
            <>
              {' '}
              <bdi dir="ltr">{orderNumber}</bdi>
            </>
          )}
        </PageTitle>
        {children}
      </Page>
    </div>
  );
}

function Loading(): ReactNode {
  const { i18n } = useLingui();
  return (
    <Frame orderNumber={null}>
      <PageLayout>
        <FullWidthPageBlock blockId={BLOCKS.header}>
          <div role="status" aria-busy="true" aria-label={i18n._('order-ops.loading')} className="grid gap-3">
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        </FullWidthPageBlock>
      </PageLayout>
    </Frame>
  );
}

function NotFound(): ReactNode {
  const { i18n } = useLingui();
  return (
    <Frame orderNumber={null}>
      <PageLayout>
        <FullWidthPageBlock blockId={BLOCKS.header}>
          <div data-testid={ORDER_DETAIL_NOT_FOUND_TEST_ID}>
            <EmptyState
              title={i18n._('order-ops.detail-not-found-title')}
              description={i18n._('order-ops.detail-not-found-body')}
            />
          </div>
        </FullWidthPageBlock>
      </PageLayout>
    </Frame>
  );
}

function LoadError({ onRetry }: { readonly onRetry: () => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Frame orderNumber={null}>
      <PageLayout>
        <FullWidthPageBlock blockId={BLOCKS.header}>
          <div role="alert" data-testid={ORDER_DETAIL_ERROR_TEST_ID} className="flex flex-wrap items-center gap-3">
            <p className="text-destructive text-sm">{i18n._('order-ops.error-load')}</p>
            <Button type="button" variant="outline" className="min-h-11" onClick={onRetry}>
              {i18n._('order-ops.retry')}
            </Button>
          </div>
        </FullWidthPageBlock>
      </PageLayout>
    </Frame>
  );
}

/** The dispatch dialog of this one order; what it changed is read again once it closes. */
function useDispatchDialog(scope: StoreScope | null, { id, orderNumber }: OrderDetailDto) {
  const [open, setOpen] = useState(false);
  const held = useHeldPermissions(scope);
  const queryClient = useQueryClient();
  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: ORDER_OPS_QUERY_KEY });
  };
  const close = (): void => {
    setOpen(false);
    refresh();
  };
  return {
    blocks: {
      canDispatch: held.has(DISPATCH_KEY),
      canSettleParcels: held.has(SETTLE_DOUBT_KEY),
      onDispatch: (): void => {
        setOpen(true);
      },
      onCarrierChanged: refresh,
    },
    slot: open ? (
      <DispatchDialogSlot scope={scope} orderIds={[id]} numbers={{ [id]: orderNumber }} onClose={close} />
    ) : null,
  };
}

/** The loaded order: header and cards. Store-bound cards wait until requests go to the order's store. */
function OrderView({ order }: { readonly order: OrderDetailDto }): ReactNode {
  const { i18n } = useLingui();
  const { dialog, setDialog, recordKept, closeDialog } = usePageDialog(order.id);
  const { state, scope } = useOrderStore(order.storeId);
  const commands = useOrderCommands(scope, order, setDialog);
  const ban = useBanDialog(order, state);
  const definitions = useCustomFieldDefinitions(scope);
  const dispatch = useDispatchDialog(scope, order);
  const blocks = orderBlocks(i18n, {
    order,
    scope,
    storeState: state,
    showFields: definitions.data === undefined || definitions.data.some((field) => field.active),
    busy: commands.busy,
    confirmPending: commands.confirmPending,
    confirmCheck: commands.confirmCheck,
    onSelect: commands.select,
    onEditContact: () => {
      setDialog('contact');
    },
    onBan: ban.open,
    ...dispatch.blocks,
  });
  return (
    <Frame orderNumber={order.orderNumber ?? order.id}>
      <PageLayout>{blocks}</PageLayout>
      {ban.slot}
      {dispatch.slot}
      <ConfirmWarningDialog check={commands.confirmCheck} label={<LtrRun>{order.orderNumber ?? order.id}</LtrRun>} />
      {state === 'ready' && dialog !== null && (
        <OrderDialogs
          {...{ dialog, scope, order }}
          onChanged={dispatch.blocks.onCarrierChanged}
          onRecordKept={recordKept}
          onClose={closeDialog}
        />
      )}
    </Frame>
  );
}

/**
 * `/cod-orders/$orderId`: one order's page. The shell comes from one read; the page then moves the session to the
 * order's store and the timeline, comments, history and fields read from there. It shows what the server lists
 * (`allowedActions`, `editable`, `capabilities`, `missingFields`) and decides none of it (ADR 0017).
 */
export function OrderDetailPage(): ReactNode {
  const params: Record<string, string | undefined> = useParams({ strict: false });
  const parsed = idSchema.safeParse(params[ORDER_ID_PARAM]);
  const detail = useOrderDetail(parsed.success ? parsed.data : undefined);
  if (!parsed.success) return <NotFound />;
  if (detail.isError && codeOf(detail.error) === NOT_FOUND_CODE) return <NotFound />;
  if (detail.isError && detail.data === undefined) {
    return (
      <LoadError
        onRetry={() => {
          void detail.refetch();
        }}
      />
    );
  }
  if (detail.data === undefined) return <Loading />;
  return <OrderView key={detail.data.id} order={detail.data} />;
}
