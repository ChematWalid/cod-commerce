import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { ReportPage } from './report-page';
import { AdsPage, ProductsPage, WilayasPage } from './view-pages';

registerShellPage('finance.report', { component: ReportPage });
registerShellPage('finance.products', { component: ProductsPage });
registerShellPage('finance.wilayas', { component: WilayasPage });
registerShellPage('finance.ads', { component: AdsPage });

defineDashboardExtension({});
