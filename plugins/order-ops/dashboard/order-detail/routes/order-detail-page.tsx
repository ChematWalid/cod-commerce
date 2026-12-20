import { BuyerBlockDialogSlot } from '@cod/plugin-merchant-shell/shell-api';
import { idSchema, ORDER_DETAIL_TEST_ID } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useQueryClient } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { Button, EmptyState, FullWidthPageBlock, Page, PageLayout, PageTitle, Skeleton } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { OrderDialogs } from '../components/order-dialogs';
import {
  ORDER_DETAIL_BLOCK_IDS as BLOCKS,
  ORDER_DETAIL_ERROR_TEST_ID,
  ORDER_DETAIL_NOT_FOUND_TEST_ID,
  ORDER_DETAIL_PAGE_ID,
  ORDER_DETAIL_QUERY_KEY,
} from '../constants';
import type { OrderDetailDto } from '../dto';
import { useOrderCommands } from '../hooks/use-order-commands';
import { useOrderStore } from '../hooks/use-order-store';
import { codeOf } from '../../model/api-error';
import { banTargetOf } from '../model/buyer';
import type { OrderDialog } from '../model/menu';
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

/** The loaded order: header and cards. Store-bound cards wait until requests go to the order's store. */
function OrderView({ order }: { readonly order: OrderDetailDto }): ReactNode {
  const { i18n } = useLingui();
  const [dialog, setDialog] = useState<OrderDialog | null>(null);
  const [banning, setBanning] = useState(false);
  const client = useQueryClient();
  const banTarget = banTargetOf(order);
  const { state, scope } = useOrderStore(order.storeId);
  const commands = useOrderCommands(scope, order.id, setDialog);
  const definitions = useCustomFieldDefinitions(scope);
  const blocks = orderBlocks(i18n, {
    order,
    scope,
    storeState: state,
    showFields: definitions.data === undefined || definitions.data.some((field) => field.active),
    busy: commands.busy,
    confirmPending: commands.confirmPending,
    onConfirm: commands.confirm,
    onSelect: commands.select,
    onEditContact: () => {
      setDialog('contact');
    },
    onBan: () => {
      setBanning(true);
    },
  });
  return (
    <Frame orderNumber={order.orderNumber ?? order.id}>
      <PageLayout>{blocks}</PageLayout>
      {banning && state === 'ready' && banTarget !== null && (
        <BuyerBlockDialogSlot
          customerId={banTarget}
          onClose={() => {
            setBanning(false);
            // The block changed the buyer's standing: the page and the list read it again.
            void client.invalidateQueries({ queryKey: ORDER_DETAIL_QUERY_KEY });
          }}
        />
      )}
      <OrderDialogs
        dialog={state === 'ready' ? dialog : null}
        scope={scope}
        order={order}
        onClose={() => {
          setDialog(null);
        }}
      />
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
  if (detail.isError) {
    if (codeOf(detail.error) === NOT_FOUND_CODE) return <NotFound />;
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
