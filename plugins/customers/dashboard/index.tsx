import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { CUSTOMER_DETAIL_ROUTE } from './constants';
import { CustomerDetailPage } from './routes/customer-detail-page';
import { CustomersPage } from './routes/customers-page';

// The list fills the shell's `orders.customers` leaf; the detail is an account-level route outside the sidebar.
registerShellPage('orders.customers', { component: CustomersPage });

defineDashboardExtension({
  routes: [{ path: CUSTOMER_DETAIL_ROUTE, component: () => <CustomerDetailPage /> }],
});
