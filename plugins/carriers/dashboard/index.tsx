import { registerCarriersTab } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { CarriersTab } from './routes/carriers-tab';

// The tab fills the Carriers tab of the shell's `delivery` leaf; delivery-pricing owns the page (D83).
registerCarriersTab(CarriersTab);

defineDashboardExtension({});
