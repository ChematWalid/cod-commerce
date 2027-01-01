import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { MissingPage } from './routes/missing-page';
import { MovementsPage } from './routes/movements-page';
import { StockPage } from './routes/stock-page';

registerShellPage('inventory.stock', { component: StockPage });
registerShellPage('inventory.movements', { component: MovementsPage });
registerShellPage('inventory.missing', { component: MissingPage });

defineDashboardExtension({});
