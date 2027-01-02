import { useLingui } from '@lingui/react';
import { FullWidthPageBlock, Page, PageLayout, PageTitle } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { useActiveStore } from '../hooks/use-store-session';
import type { StoreScope } from '../model/types';
import { useStoreScope } from '../store-bound/use-store-scope';

interface BusinessPageProps {
  readonly pageId: string;
  readonly titleId: string;
  /** The element that takes the focus when the one that held it is gone. */
  readonly elementId: string;
  readonly testId: string;
  readonly children: (scope: StoreScope | null) => ReactNode;
}

/** A page about the whole business: it asks through the open store, and starts over when that changes. */
export function BusinessPage({ pageId, titleId, elementId, testId, children }: BusinessPageProps): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(useActiveStore());
  return (
    <Page pageId={pageId}>
      <PageTitle>{i18n._(titleId)}</PageTitle>
      <PageLayout>
        <FullWidthPageBlock blockId={pageId}>
          <div
            key={scope?.storeId}
            id={elementId}
            tabIndex={-1}
            data-testid={testId}
            className="@container grid grid-cols-1 gap-6 outline-none"
          >
            {children(scope)}
          </div>
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}
