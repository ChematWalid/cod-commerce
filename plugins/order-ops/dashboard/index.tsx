import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { StatusSettingsPage } from './routes/status-settings-page';

// Settings → Status customization fills the shell's `settings.statuses` leaf, never a stock nav item.
registerShellPage('settings.statuses', { component: StatusSettingsPage });

defineDashboardExtension({});
