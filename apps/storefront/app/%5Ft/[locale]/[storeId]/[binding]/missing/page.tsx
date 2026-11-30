import type { Metadata } from 'next';
import { type ReactNode, Suspense } from 'react';
import { t } from '../../../../../../src/i18n/messages';
import { STORE_NOT_FOUND_PAGE_PATH } from '../../../../../../src/tenancy/store-page-path';
import { storeMetadata, tenantMetadata } from '../../../../../../src/seo/metadata';
import type { TenantRouteParams } from '../../../../../../src/tenancy/verified-tenant';
import { NotFoundPageContent } from '../../../../../../src/views/not-found-page';

interface MissingPageProps {
  readonly params: Promise<TenantRouteParams>;
}

export function generateMetadata({ params }: MissingPageProps): Promise<Metadata> {
  return tenantMetadata(params, (tenant) =>
    storeMetadata(tenant, {
      path: STORE_NOT_FOUND_PAGE_PATH,
      title: t(tenant.locale, 'notFound.title'),
      indexable: false,
    }),
  );
}

/** The store's own not-found page, inside its header and footer; the proxy sends unknown paths here with a 404. */
export default function MissingPage({ params }: MissingPageProps): ReactNode {
  return (
    <Suspense fallback={null}>
      <NotFoundPageContent params={params} />
    </Suspense>
  );
}
