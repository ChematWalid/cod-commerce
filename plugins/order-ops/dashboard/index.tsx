import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { COD_ORDER_ROUTES } from '@cod/shared';
import { defineDashboardExtension } from '@vendure/dashboard';
import { OrderCreatePage } from './order-create/routes/order-create-page';
import { OrderEditPage } from './order-create/routes/order-edit-page';
import { OrderDetailPage } from './order-detail/routes/order-detail-page';
import { OrdersListPage } from './routes/orders-list-page';
import { StatusSettingsPage } from './routes/status-settings-page';

// The orders list fills the shell's `orders.all` leaf, Settings → Status customization fills the shell's `settings.statuses` leaf, never a stock nav item.
registerShellPage('orders.all', { component: OrdersListPage });
registerShellPage('settings.statuses', { component: StatusSettingsPage });

// The order pages are business-level routes outside the sidebar (P4.S2's list links `COD_ORDER_ROUTES`); the page
// moves the session to the order's store itself.
defineDashboardExtension({
  routes: [
    { path: COD_ORDER_ROUTES.detail, component: () => <OrderDetailPage /> },
    { path: COD_ORDER_ROUTES.create, component: () => <OrderCreatePage /> },
    { path: COD_ORDER_ROUTES.edit, component: () => <OrderEditPage /> },
  ],
});
