import { storeTag, themeTag } from '@cod/shared';
import { cacheLife, cacheTag } from 'next/cache';
import type { ReactNode } from 'react';
import type { TenantRouteParams } from '../tenancy/verified-tenant';
import { renderPage } from '../theme/render-page';
import { themeSource } from '../theme/theme-source';
import { basePageData, type PageBodyProps } from './page-data';
import { requireTenant } from './require-tenant';

async function NotFoundBody({ tenant, themeName }: PageBodyProps): Promise<ReactNode> {
  'use cache';
  cacheTag(storeTag(tenant.storeId), themeTag(tenant.storeId));
  cacheLife('hours');
  return renderPage('not-found', themeSource.themeNamed(themeName), await basePageData(tenant));
}

/** The store's not-found page in its language and theme, cached per store like its other pages. */
export async function NotFoundPageContent({ params }: { params: Promise<TenantRouteParams> }): Promise<ReactNode> {
  const tenant = await requireTenant(await params);
  if (tenant === null) return null;
  return <NotFoundBody tenant={tenant} themeName={themeSource.themeNameFor(tenant.store)} />;
}
