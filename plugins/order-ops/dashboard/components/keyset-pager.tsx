import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ORDERS_NEXT_TEST_ID, ORDERS_PREV_TEST_ID } from '../constants';
import type { OrderPageInfoDto } from '../dto';

interface KeysetPagerProps {
  readonly pageInfo: OrderPageInfoDto;
  readonly busy: boolean;
  readonly onPrevious: (cursor: string) => void;
  readonly onNext: (cursor: string) => void;
}

/**
 * Previous and Next over a keyset list (the shell's `ListPager` is offset-only): a page knows only its end cursors,
 * so there is no page number or total. Hidden when everything fits on one page.
 */
export function KeysetPager({ pageInfo, busy, onPrevious, onNext }: KeysetPagerProps): ReactNode {
  const { i18n } = useLingui();
  const { startCursor, endCursor, hasPreviousPage, hasNextPage } = pageInfo;
  if (!hasPreviousPage && !hasNextPage) return null;
  return (
    <nav aria-label={i18n._('order-ops.pager-label')} className="flex items-center justify-between gap-2">
      <Button
        variant="outline"
        size="sm"
        data-testid={ORDERS_PREV_TEST_ID}
        disabled={busy || !hasPreviousPage || startCursor === null}
        onClick={() => {
          if (startCursor !== null) onPrevious(startCursor);
        }}
      >
        {i18n._('order-ops.pager-previous')}
      </Button>
      <Button
        variant="outline"
        size="sm"
        data-testid={ORDERS_NEXT_TEST_ID}
        disabled={busy || !hasNextPage || endCursor === null}
        onClick={() => {
          if (endCursor !== null) onNext(endCursor);
        }}
      >
        {i18n._('order-ops.pager-next')}
      </Button>
    </nav>
  );
}
