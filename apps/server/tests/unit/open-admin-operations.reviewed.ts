import { REFUSED_VENDURE_MUTATIONS } from '@cod/plugin-order-ops';

/**
 * Admin API operations that any signed-in administrator (or anyone) may call without a tenant guard, each reviewed
 * for what it reads (D500). Adding one means checking that it reads no tenant table, or reads only the caller's
 * own rows, and writing down why. Reviewed 2026-11-12 against Vendure 3.8.1, with a live two-business probe.
 */
const OWN_ACCOUNT = "acts on the caller's own user only (ctx.activeUserId), never on an id from the input";
const TOKEN_BEARER =
  'acts on the owner of a mailed token; holding the link proves the mailbox (two-business.tokens tests)';

export const REVIEWED_OPEN_OPERATIONS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    Object.keys(REFUSED_VENDURE_MUTATIONS).map((mutation) => [
      mutation,
      'refused for everyone before anything is read',
    ]),
  ),
  accountProfile: OWN_ACCOUNT,
  updateAccountProfile: OWN_ACCOUNT,
  accountStatus: OWN_ACCOUNT,
  changeAccountPassword: OWN_ACCOUNT,
  requestEmailChange: `${OWN_ACCOUNT}; answers the same for a free and a taken address`,
  resendEmailVerification: OWN_ACCOUNT,
  verifyEmailOtp: OWN_ACCOUNT,
  activeAdministrator: OWN_ACCOUNT,
  updateActiveAdministrator: `${OWN_ACCOUNT}; the auth plugin refuses an address change here`,
  setActiveAdministratorAvatar: `${OWN_ACCOUNT}; the photo is a system asset on no channel`,
  me: "the caller's user and the channels it holds a role on, whatever channel token is sent",
  confirmEmailChange: TOKEN_BEARER,
  verifyEmail: TOKEN_BEARER,
  resetPassword: TOKEN_BEARER,
  login: 'starts a session for the given credentials; the same answer for an unknown address',
  authenticate: 'starts a session for the given credentials; the same answer for an unknown address',
  logout: "ends the caller's own session",
  requestPasswordReset: 'always answers success; the mail goes to the address owner only',
  registerMerchant: 'creates a new business; says only that an address or subdomain is taken (D27)',
  authPublicConfig: 'deployment settings (OAuth providers, Turnstile); no tenant data',
  subdomainAvailability: 'public by design: a subdomain is a public host name; rate-limited',
  switchableStores: "the caller's business's active stores on which the session holds a role (switchable-stores tests)",
  activeChannel: "Vendure checks Authenticated on the request's channel, so another business's token is FORBIDDEN",
  globalSettings: 'platform-wide settings (languages, server config); no business data',
  entityDuplicators: 'the static list of duplicators and the permissions they need',
  duplicateEntity:
    "checks the duplicator's stock permission, which no merchant role holds, before reading anything, then the channel",
  getSettingsStoreValue: 'no settings-store field is registered, so there is nothing to read',
  getSettingsStoreValues: 'no settings-store field is registered, so there is nothing to read',
  setSettingsStoreValue: 'no settings-store field is registered, so there is nothing to write',
  setSettingsStoreValues: 'no settings-store field is registered, so there is nothing to write',
};

const names = (list: string): readonly string[] => list.trim().split(/\s+/);

export const ALLOWED_VENDURE_MUTATIONS: Readonly<Record<string, readonly string[]>> = {
  'sets up accounts, roles, keys and sessions': names(`
    createAdministrator updateAdministrator updateActiveAdministrator setActiveAdministratorAvatar
    deleteAdministrator deleteAdministrators assignRoleToAdministrator createApiKey updateApiKey deleteApiKeys
    rotateApiKey login authenticate logout requestPasswordReset resetPassword createRole updateRole deleteRole
    deleteRoles
  `),
  'sets up places, taxes, payment, delivery and promotions for later orders; a placed order keeps its own amounts':
    names(`
    createCountry updateCountry deleteCountry deleteCountries createProvince updateProvince deleteProvince
    createZone updateZone deleteZone deleteZones addMembersToZone removeMembersFromZone createTaxCategory
    updateTaxCategory deleteTaxCategory deleteTaxCategories createTaxRate updateTaxRate deleteTaxRate
    deleteTaxRates createPaymentMethod updatePaymentMethod deletePaymentMethod deletePaymentMethods
    assignPaymentMethodsToChannel removePaymentMethodsFromChannel createShippingMethod updateShippingMethod
    deleteShippingMethod deleteShippingMethods assignShippingMethodsToChannel removeShippingMethodsFromChannel
    createPromotion updatePromotion deletePromotion deletePromotions assignPromotionsToChannel
    removePromotionsFromChannel
  `),
  'sets up the platform and its stores; our provisioning makes real stores, and no units or order states change':
    names(`
    createSeller updateSeller deleteSeller deleteSellers updateStockLocation
    setSettingsStoreValue setSettingsStoreValues
  `),
  'removes a channel no store is on; one of a store is refused, since its orders would leave it': names(`
    deleteChannel deleteChannels
  `),
  'sets up the platform; its counting fields are refused one by one': names(`
    createChannel updateChannel updateGlobalSettings
  `),
  "platform staff correct a variant's texts, price or options; its stock fields are refused one by one": names(`
    createProductVariants updateProductVariant updateProductVariants
  `),
  'shows, hides, groups or describes products; the units and the open orders of a variant stay': names(`
    createProduct updateProduct updateProducts deleteProduct deleteProducts deleteProductVariant
    deleteProductVariants addOptionGroupToProduct removeOptionGroupFromProduct assignProductsToChannel
    removeProductsFromChannel assignProductVariantsToChannel removeProductVariantsFromChannel
    createProductOptionGroup updateProductOptionGroup deleteProductOptionGroup deleteProductOptionGroups
    createProductOption updateProductOption deleteProductOption assignProductOptionGroupsToChannel
    removeProductOptionGroupsFromChannel createCollection updateCollection deleteCollection deleteCollections
    moveCollection assignCollectionsToChannel removeCollectionsFromChannel createFacet updateFacet deleteFacet
    deleteFacets createFacetValue createFacetValues updateFacetValue updateFacetValues deleteFacetValues
    assignFacetsToChannel removeFacetsFromChannel createAssets updateAsset deleteAsset deleteAssets
    assignAssetsToChannel createTag updateTag deleteTag reindex runPendingSearchIndexUpdates
  `),
  'copies a product, a collection, a facet or a promotion; the catalog makes every new variant uncounted': names(`
    duplicateEntity
  `),
  "changes a buyer's record; a placed order keeps its own name and address": names(`
    createCustomer updateCustomer deleteCustomer deleteCustomers createCustomerAddress updateCustomerAddress
    deleteCustomerAddress addNoteToCustomer updateCustomerNote deleteCustomerNote verifyCustomerAccount
    createCustomerGroup updateCustomerGroup deleteCustomerGroup deleteCustomerGroups addCustomersToGroup
    removeCustomersFromGroup
  `),
  'writes a note beside an order; its state, lines and payments stay': names(`
    addNoteToOrder updateOrderNote deleteOrderNote
  `),
  'clears a draft left from before: only a draft, which holds no units and no payment': names(`
    deleteDraftOrder
  `),
  'runs or stops our own background work, which takes its own locks': names(`
    removeSettledJobs cancelJob flushBufferedJobs updateScheduledTask runScheduledTask
  `),
};
