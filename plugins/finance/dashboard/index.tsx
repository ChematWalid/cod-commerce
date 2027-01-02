import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { WalletsPage } from './routes/wallets-page';

registerShellPage('finance.wallets', { component: WalletsPage });

defineDashboardExtension({});
