import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { StudyPage } from './routes/study-page';

registerShellPage('finance.study', { component: StudyPage });

defineDashboardExtension({});
