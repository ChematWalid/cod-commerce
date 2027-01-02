import { BusinessPage } from '@cod/plugin-merchant-shell/shell-api';
import type { ReactNode } from 'react';
import { AdsScreen } from './components/ads-screen';
import { ProductsScreen } from './components/products-screen';
import { WilayasScreen } from './components/wilayas-screen';
import { ADS_PAGE, PRODUCTS_PAGE, WILAYAS_PAGE } from './constants';

export function ProductsPage(): ReactNode {
  return (
    <BusinessPage {...PRODUCTS_PAGE} titleId="profit.products-title">
      {(scope) => <ProductsScreen scope={scope} />}
    </BusinessPage>
  );
}

export function WilayasPage(): ReactNode {
  return (
    <BusinessPage {...WILAYAS_PAGE} titleId="profit.wilayas-title">
      {(scope) => <WilayasScreen scope={scope} />}
    </BusinessPage>
  );
}

export function AdsPage(): ReactNode {
  return (
    <BusinessPage {...ADS_PAGE} titleId="profit.ads-title">
      {(scope) => <AdsScreen scope={scope} />}
    </BusinessPage>
  );
}
