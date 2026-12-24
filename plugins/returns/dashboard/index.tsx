import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { withExactReturnId } from './model/returns-search';
import { ReturnsPage } from './routes/returns-page';

// A plain `?returnId=` link: this module loads before the dashboard builds its router.
const { pathname, search, hash } = window.location;
if (withExactReturnId(search) !== search) {
  window.history.replaceState(window.history.state, '', `${pathname}${withExactReturnId(search)}${hash}`);
}

// The returns page fills the shell's `tracking.returns` leaf (`/tracking/returns`), never a stock nav item.
registerShellPage('tracking.returns', { component: ReturnsPage });

defineDashboardExtension({});
