import './styles/rtl.css';
import { defineDashboardExtension } from '@vendure/dashboard';
import { AccountMenu } from './components/account-menu';
import { AssistantPlaceholder } from './components/assistant-placeholder';
import { CreditsPlaceholder } from './components/credits-placeholder';
import { DocumentTitleBrand } from './components/document-title-brand';
import { DocumentLangSync } from './components/document-lang-sync';
import { LoginBrand, LoginWelcome } from './components/login-brand';
import { MerchantRouteGuard } from './components/merchant-route-guard';
import { NotificationsPlaceholder } from './components/notifications-placeholder';
import { PlatformStaffFlag } from './components/platform-staff-flag';
import { StoreSwitcher } from './components/store-switcher';
import {
  ACCOUNT_TOOLBAR_ITEM_ID,
  ASSISTANT_TOOLBAR_ITEM_ID,
  CREDITS_TOOLBAR_ITEM_ID,
  DOCUMENT_LANG_PROVIDER_ID,
  DOCUMENT_TITLE_PROVIDER_ID,
  MERCHANT_ROUTE_GUARD_PROVIDER_ID,
  NOTIFICATIONS_TOOLBAR_ITEM_ID,
  PLATFORM_STAFF_FLAG_PROVIDER_ID,
  STOCK_ALERTS_TOOLBAR_ITEM_ID,
  STORE_SWITCHER_TOOLBAR_ITEM_ID,
} from './constants';
import { withExactIds } from './model/exact-ids';
import { buildMerchantNav } from './model/nav-config';
import { SHELL_NAV_ICONS } from './nav/icons';
import { registerShellPage } from './registry/shell-pages';
import { GeneralSettingsPage } from './routes/general-settings-page';
import { shellRoutes } from './routes/shell-routes';

// A plain link with a long id: this module loads before the dashboard builds its router.
const { pathname, search, hash } = window.location;
if (withExactIds(search) !== search) {
  window.history.replaceState(window.history.state, '', `${pathname}${withExactIds(search)}${hash}`);
}

registerShellPage('settings.general', { component: GeneralSettingsPage });

defineDashboardExtension({
  routes: [...shellRoutes],
  navSections: (config) => buildMerchantNav(config, SHELL_NAV_ICONS),
  login: { logo: { component: LoginBrand }, beforeForm: { component: LoginWelcome } },
  // Items without a position come first, in this order; the bell replaces the stock alerts and the account menu follows.
  toolbarItems: [
    { id: CREDITS_TOOLBAR_ITEM_ID, component: CreditsPlaceholder },
    { id: ASSISTANT_TOOLBAR_ITEM_ID, component: AssistantPlaceholder },
    { id: STORE_SWITCHER_TOOLBAR_ITEM_ID, component: StoreSwitcher },
    {
      id: NOTIFICATIONS_TOOLBAR_ITEM_ID,
      component: NotificationsPlaceholder,
      position: { itemId: STOCK_ALERTS_TOOLBAR_ITEM_ID, order: 'replace' },
    },
    {
      id: ACCOUNT_TOOLBAR_ITEM_ID,
      component: AccountMenu,
      position: { itemId: STOCK_ALERTS_TOOLBAR_ITEM_ID, order: 'after' },
    },
  ],
  customProviders: [
    { id: DOCUMENT_LANG_PROVIDER_ID, component: DocumentLangSync },
    { id: DOCUMENT_TITLE_PROVIDER_ID, component: DocumentTitleBrand },
    { id: PLATFORM_STAFF_FLAG_PROVIDER_ID, component: PlatformStaffFlag },
    { id: MERCHANT_ROUTE_GUARD_PROVIDER_ID, location: 'layout', component: MerchantRouteGuard },
  ],
});
