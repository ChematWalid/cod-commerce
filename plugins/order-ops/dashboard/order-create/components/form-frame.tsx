import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import {
  Button,
  buttonVariants,
  cn,
  EmptyState,
  FullWidthPageBlock,
  Page,
  PageLayout,
  PageTitle,
  Skeleton,
} from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { COD_ORDER_ROUTES } from '@cod/shared';
import { ORDER_FORM_BLOCK_IDS } from '../constants';

interface FormFrameProps {
  readonly pageId: string;
  readonly testId: string;
  readonly titleId: string;
  /** Shown after the title, set apart from it (an order number). */
  readonly titleSuffix?: string | null;
  readonly children: ReactNode;
}

/** The page's frame in every state, so the route always has its marker and title. */
export function FormFrame({ pageId, testId, titleId, titleSuffix = null, children }: FormFrameProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div data-testid={testId} className="contents">
      <Page pageId={pageId}>
        <PageTitle>
          {i18n._(titleId)}
          {titleSuffix !== null && (
            <>
              {' '}
              <bdi dir="ltr">{titleSuffix}</bdi>
            </>
          )}
        </PageTitle>
        <PageLayout>
          <FullWidthPageBlock blockId={ORDER_FORM_BLOCK_IDS.banner}>{children}</FullWidthPageBlock>
        </PageLayout>
      </Page>
    </div>
  );
}

/** Grey bars while the page reads what it needs; announced as busy. */
export function FormLoading(): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="status" aria-busy="true" aria-label={i18n._('order-ops.loading')} className="grid gap-3">
      <Skeleton className="h-7 w-2/3" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

/** A read failed: what happened (the server's sentence when it gave one) and a retry. */
export function FormLoadError({
  messageId,
  onRetry,
}: {
  readonly messageId: string;
  readonly onRetry: () => void;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3">
      <p className="text-destructive text-sm">{i18n._(messageId)}</p>
      <Button type="button" variant="outline" className="min-h-11" onClick={onRetry}>
        {i18n._('order-ops.retry')}
      </Button>
    </div>
  );
}

interface FormNoticeProps {
  readonly titleId: string;
  readonly bodyId: string;
  readonly testId: string;
  /** An order the notice offers to go back to. */
  readonly backToOrderId?: string;
}

/** A page that cannot be used: why, and the way back. */
export function FormNotice({ titleId, bodyId, testId, backToOrderId }: FormNoticeProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div data-testid={testId} className="grid justify-items-center gap-3">
      <EmptyState title={i18n._(titleId)} description={i18n._(bodyId)} />
      {backToOrderId !== undefined && (
        <Link
          to={COD_ORDER_ROUTES.detail}
          params={{ orderId: backToOrderId }}
          className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11')}
        >
          {i18n._('order-ops.form-back-to-order')}
        </Link>
      )}
    </div>
  );
}
