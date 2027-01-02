import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { LocationsPage } from './routes/locations-page';
import { MissingPage } from './routes/missing-page';
import { MovementsPage } from './routes/movements-page';
import { PackagingPage } from './routes/packaging-page';
import { StockPage } from './routes/stock-page';

registerShellPage('inventory.stock', { component: StockPage });
registerShellPage('inventory.packaging', { component: PackagingPage });
registerShellPage('inventory.movements', { component: MovementsPage });
registerShellPage('settings.locations', { component: LocationsPage });
registerShellPage('inventory.missing', { component: MissingPage });

defineDashboardExtension({});
