import { registerMoneyMap, registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { MoneyMap } from './components/money-map';
import { CostsPage } from './costs/costs-page';
import { WalletsPage } from './routes/wallets-page';

registerShellPage('finance.wallets', { component: WalletsPage });
registerShellPage('finance.costs', { component: CostsPage });
registerMoneyMap(MoneyMap);

defineDashboardExtension({});
