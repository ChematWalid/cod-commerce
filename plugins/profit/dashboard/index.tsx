import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { ReportPage } from './report-page';

registerShellPage('finance.report', { component: ReportPage });

defineDashboardExtension({});
