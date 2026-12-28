import {
  LoadError as ShellLoadError,
  LoadingRows as ShellLoadingRows,
  Pager,
  TapButton,
} from '@cod/plugin-merchant-shell/shell-api';
import type { StockPageInfo } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { EmptyState } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { errorWordsOf, isForbidden } from '../model/errors';
import { FIRST_PAGE, type PagePosition } from '../model/url-state';

export function LoadingRows(): ReactNode {
  return <ShellLoadingRows labelId="inventory.loading" />;
}

export function LoadError({ error, onRetry }: { readonly error: unknown; readonly onRetry: () => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <ShellLoadError
      messageId={errorWordsOf(error, i18n.locale).id}
      retryId="inventory.retry"
      onRetry={isForbidden(error) ? undefined : onRetry}
    />
  );
}

export function NoMatch({ onClear }: { readonly onClear: () => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid justify-items-center gap-3">
      <EmptyState title={i18n._('inventory.no-match-title')} description={i18n._('inventory.no-match-body')} />
      <TapButton variant="outline" onClick={onClear}>
        {i18n._('inventory.clear-filters')}
      </TapButton>
    </div>
  );
}

interface PagesProps {
  readonly pageInfo: StockPageInfo;
  readonly isBusy: boolean;
  readonly onPage: (position: PagePosition) => void;
}

export function Pages({ pageInfo, isBusy, onPage }: PagesProps): ReactNode {
  return (
    <Pager
      labelId="inventory.pager"
      previousId="inventory.previous-page"
      nextId="inventory.next-page"
      busy={isBusy}
      pageInfo={pageInfo}
      onPrevious={(before) => {
        onPage({ ...FIRST_PAGE, before });
      }}
      onNext={(after) => {
        onPage({ ...FIRST_PAGE, after });
      }}
    />
  );
}
