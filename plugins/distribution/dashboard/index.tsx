import { registerShellPage } from '@cod/plugin-merchant-shell/shell-api';
import { DistributionPage } from './routes/distribution-page';

// The page fills the shell's `team.distribution` leaf (/team/distribution), never a stock nav item (D83).
registerShellPage('team.distribution', { component: DistributionPage });
