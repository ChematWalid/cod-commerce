import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { TrackingPage } from './routes/tracking-page';

// The tracking page fills the shell's `tracking.shipments` leaf (`/tracking`), never a stock nav item.
registerShellPage('tracking.shipments', { component: TrackingPage });

defineDashboardExtension({});
