import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { HeldOrdersPage } from './routes/held-orders-page';

// The held orders fill the shell's `orders.spam` leaf, never a stock nav item (D83).
registerShellPage('orders.spam', { component: HeldOrdersPage });
