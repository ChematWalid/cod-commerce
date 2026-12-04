import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { HeldOrdersPage } from './routes/held-orders-page';
import { SpamSettingsPage } from './routes/spam-settings-page';

// The held orders fill the shell's `orders.spam` leaf and the settings its store-scoped `settings.spam` leaf, never a
// stock nav item (D83).
registerShellPage('orders.spam', { component: HeldOrdersPage });
registerShellPage('settings.spam', { component: SpamSettingsPage });
