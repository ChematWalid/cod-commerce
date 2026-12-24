/** Injection tokens of the plugin's ports; the adapters behind them are wired in `infrastructure/collections.providers.ts`. */
export const DEFINITION_REPOSITORY = Symbol('CollectionsDefinitionRepository');
export const MEMBER_REPOSITORY = Symbol('CollectionsMemberRepository');
export const STORE_LOCK = Symbol('CollectionsStoreLock');
export const PRODUCT_FACTS = Symbol('CollectionsProductFacts');
export const ID_GENERATOR = Symbol('CollectionsIdGenerator');
export const TRANSACTION = Symbol('CollectionsTransaction');
export const VENDURE_COLLECTIONS = Symbol('CollectionsVendureCollections');
export const COLLECTION_EVENTS = Symbol('CollectionsEvents');
export const DESCRIPTION_SANITIZER = Symbol('CollectionsDescriptionSanitizer');
/** The bundle of `CollectionPorts` every collection use case is built from. */
export const COLLECTION_PORTS = Symbol('CollectionsPorts');
export const STORE_RECONCILE_QUEUE = Symbol('CollectionsStoreReconcileQueue');
export const BUSINESS_DIRECTORY = Symbol('CollectionsBusinessDirectory');
export const COLLECTION_SIGNALS = Symbol('CollectionsSignals');
