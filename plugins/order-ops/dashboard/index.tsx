import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { OrdersListPage } from './routes/orders-list-page';
import { StatusSettingsPage } from './routes/status-settings-page';

// The orders list fills the shell's `orders.all` leaf, Settings → Status customization fills the shell's `settings.statuses` leaf, never a stock nav item.
registerShellPage('orders.all', { component: OrdersListPage });
registerShellPage('settings.statuses', { component: StatusSettingsPage });

defineDashboardExtension({});
