/**
 * The only module of the merchant shell that another plugin's dashboard imports, as
 * `@cod/plugin-merchant-shell/shell-api` (D83, D92). Dashboard code only: it reaches `@vendure/dashboard`.
 */
export { registerShellPage, type ShellPage } from './registry/shell-pages';
export {
  BuyerBlockDialogSlot,
  type BuyerBlockDialogProps,
  registerBuyerBlockDialog,
} from './registry/buyer-block-slot';
export {
  type CancelAnswers,
  CancelParcelQuestionSlot,
  type CancelParcelQuestionProps,
  DispatchDialogSlot,
  type DispatchDialogProps,
  type DispatchScreens,
  OrderParcelNoticeSlot,
  type OrderParcelNoticeProps,
  ParcelCheckNoticeSlot,
  type ParcelCheckNoticeProps,
  registerDispatch,
  ShipmentCardSlot,
  type ShipmentCardProps,
} from './registry/dispatch-slot';
export { CarriersTabSlot, type CarriersTabProps, registerCarriersTab } from './registry/carriers-tab-slot';
export { type MoneyMapProps, MoneyMapSlot, registerMoneyMap } from './registry/money-map-slot';
export { ACTIVE_STORE_ALIAS, storePathFor } from './model/store-path';
export { settledStoresOf } from './model/store-session';
export type { ShellLeafId } from './model/tree';
export type { ShellPageProps, SwitchableStoreView } from './model/types';
export { useActiveStore, useIsStoreChosen } from './hooks/use-store-session';
export { useSettledActiveChannel } from './hooks/use-settled-active-channel';
export { useStoreCarriers, useSwitchableStores } from './queries';
export { type CarrierFieldView, carrierFieldView, carrierIdOf, NO_CARRIER } from './model/default-carrier';
export { type SubdomainCheck, useSubdomainAvailability } from './hooks/use-subdomain-availability';
export { StoreLanguageSelect } from './components/store-language-select';
export { SubdomainField } from './components/subdomain-field';
export { TextField } from './components/text-field';
export { AddressText } from './components/address-text';
export { Arrow } from './components/arrow';
// Icons come from the shell, the one place that has the icon set.
export { Copy as CopyIcon } from 'lucide-react';
export { LtrRun } from './components/ltr-run';
export { ListPager } from './components/list-pager';
export { ListSearch } from './components/list-search';
export { ListToolbar } from './components/list-toolbar';
export { AssigneeField } from './components/assignee-field';
export { type Choice, ChoiceField, CommitField } from './components/filter-fields';
export { FilterSheet } from './components/filter-sheet';
export { useAssignableMembers } from './store-bound/use-assignable-members';
export { OrderLink } from './components/order-link';
export { PackContents } from './components/pack-contents';
export { PhoneDetails } from './components/phone-details';
export { ThumbnailPlaceholder } from './components/thumbnail-placeholder';
export { ConfirmDeleteDialog } from './components/confirm-delete-dialog';
export {
  DEFAULT_STORE_LANGUAGE,
  PRODUCT_MATCHES_LIMIT,
  STORE_LANGUAGE_OPTIONS,
  SUBDOMAIN_REASON_MESSAGE_IDS,
} from './constants';
export { usePlatformStaff } from './hooks/use-platform-staff';
export { MerchantNotFound } from './components/merchant-route-guard';
export { StoreScopedPage, type StoreScopedPageProps } from './components/store-scoped-page';
// Store-bound queries and writes for the dashboards of later plugins (catalog-packs, catalog-import; D2201), copied
// from catalog's own, which keeps its copy until a follow-up moves it here.
export { readRequestToken, type StoreScope, storeQuery } from './store-bound/store-query';
export {
  fetchForStore,
  isStoreSwitched,
  isStoreTokenMissing,
  retriesStoreSwitch,
  sendForStore,
  StoreSwitchedError,
  StoreTokenMissingError,
} from './store-bound/store-fetch';
export { placeholderWithinStore } from './store-bound/store-placeholder';
export { useStoreScope } from './store-bound/use-store-scope';
export {
  HELD_PERMISSIONS_QUERY_KEY,
  useHeldPermissions,
  useHeldPermissionsAnswer,
} from './store-bound/use-held-permissions';
export { ErrorText } from './components/error-text';
export { CountText, NameText, OrderTextLink } from './components/inline-texts';
export { TextAreaField } from './components/text-area-field';
export { keepFocusIn } from './model/keep-focus-in';
export { useIsShown } from './hooks/use-is-shown';
export { useRequestKey } from './hooks/use-request-key';
export { useSay } from './hooks/use-say';
export { useSaveEnds } from './hooks/use-save-ends';
export { useSettled } from './hooks/use-settled';
export { type ChangeUrl, type UrlState, useUrlState } from './hooks/use-url-state';
export { ChoiceGroup } from './components/choice-group';
export { TabBar } from './components/tab-bar';
export { ActionButton } from './components/action-button';
export { SwitchRow } from './components/switch-row';
export { TapButton } from './components/tap-button';
export { Fact } from './components/fact';
export { Day, Money, SignedMoney } from './components/money';
export { useFormats } from './hooks/use-formats';
export { FigureTile } from './components/figure-tile';
export { Quiet, Section } from './components/section';
export { type Column, RowList } from './components/row-list';
export * from './components/list-parts';
export { DayRangeFields } from './components/day-range-fields';
export { BusinessPage } from './components/business-page';
export { useArchivedStores } from './hooks/use-archived-stores';
export { useBusinessStores } from './hooks/use-business-stores';
export { RowMenu } from './components/row-menu';
export { PanelFrame } from './components/panel-frame';
export { type PickedProduct, ProductMatches, ProductPicker, ProductSearch } from './components/product-picker';
export { LoadError, LoadingRows, Pager } from './components/list-states';
export { DateField, SelectField } from './components/fields';
export { Modal } from './components/modal';
export { useStorePages } from './store-bound/use-store-pages';
export { createApiRequest } from './store-bound/create-api-request';
export type { ApiRequestOptions } from './model/api-request';
