import { registerBuyerBlockDialog, registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { CUSTOMER_DETAIL_ROUTE } from './constants';
import { OrderBanDialog } from './components/order-ban-dialog';
import { CustomerDetailPage } from './routes/customer-detail-page';
import { CustomersPage } from './routes/customers-page';

// The list fills the shell's `orders.customers` leaf; the detail is an account-level route outside the sidebar.
registerShellPage('orders.customers', { component: CustomersPage });
// The order page's Ban button opens the same block dialog (issue 525); order-ops cannot import customers.
registerBuyerBlockDialog(OrderBanDialog);

defineDashboardExtension({
  routes: [{ path: CUSTOMER_DETAIL_ROUTE, component: () => <CustomerDetailPage /> }],
});
