import { registerShellPage, storePathFor } from '@cod/plugin-merchant-shell/shell-api';
import { defineDashboardExtension } from '@vendure/dashboard';
import { NEW_RULE_PATH, ruleEditorPathOf } from './constants';
import { EditRulePage, NewRulePage } from './routes/rule-builder-page';
import { HeldOrdersPage } from './routes/held-orders-page';
import { SpamSettingsPage } from './routes/spam-settings-page';

/** The router's names for the URL's store and rule. */
const STORE_ID_PARAM = '$storeId';
const RULE_ID_PARAM = '$ruleId';

// The held orders fill the shell's `orders.spam` leaf and the settings its store-scoped `settings.spam` leaf, never a
// stock nav item (D83). The rule builder's pages are store-scoped routes outside the sidebar (D4609).
registerShellPage('orders.spam', { component: HeldOrdersPage });
registerShellPage('settings.spam', { component: SpamSettingsPage });

defineDashboardExtension({
  routes: [
    { path: storePathFor(NEW_RULE_PATH, STORE_ID_PARAM), component: () => <NewRulePage /> },
    { path: storePathFor(ruleEditorPathOf(RULE_ID_PARAM), STORE_ID_PARAM), component: () => <EditRulePage /> },
  ],
});
