import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { ReturnsPage } from './routes/returns-page';

// The returns page fills the shell's `tracking.returns` leaf (`/tracking/returns`), never a stock nav item.
registerShellPage('tracking.returns', { component: ReturnsPage });

defineDashboardExtension({});
