/**
 * The api port of each e2e file. Files run one at a time, but a distinct port per file means a server left
 * behind by a crashed file never answers for the next one.
 */
export const E2E_PORTS = {
  smoke: 3051,
  readyz: 3052,
  redisDown: 3053,
  activeQueues: 3054,
  /** The health server of the worker that `worker-health.e2e.test.ts` boots with `bootstrapWorker`. */
  workerHealth: 3055,
  /** A worker never listens on its api port; Vendure's config still needs one. */
  workerApiUnused: 3056,
  bearerClient: 3057,
  authEmail: 3058,
  authEmailRetry: 3059,
  workerPools: 3060,
  platformQueues: 3061,
  internalOnly: 3062,
  valkeyLoss: 3063,
  isolation: 3064,
  p2Isolation: 3065,
  p3Isolation: 3066,
  /** P3.S1's delivery-pricing rows: their own world, so their own file and port (merged next to P3.S2's). */
  p3DeliveryPricingIsolation: 3067,
  /** P3.S4a's order intake rows: two businesses ordering, holding and listing through the full server. */
  p3IntakeIsolation: 3068,
  /** The local Turnstile siteverify stub `p3-intake-isolation.e2e.test.ts` points the intake at. */
  p3IntakeSiteverify: 3069,
  /** The Apollo CSRF prevention check on GraphQL multipart uploads (#312). */
  csrfPrevention: 3070,
  /** P4.S5's spam gate: two businesses' storefront submits weighed by the spam evaluator through the full server. */
  p4SpamGate: 3071,
  /** P4.S5's held orders API (Task 9): list, by device, not spam, discard, block, summary. */
  p4SpamHeld: 3072,
  /** P4.S5's spam settings and lists API (Task 10). */
  p4SpamLists: 3073,
  /** P4.S5's ban and unban (Task 11). */
  p4SpamBan: 3074,
  /** P4.S5's daily summary job (Task 12). */
  p4SpamSummary: 3075,
  /** P4.S1's order-ops rows: two businesses with a placed order each, acting on, commenting and settling their own. */
  p4OrderOpsIsolation: 3076,
  /** P4.S2's orders list rows: list, counts, search, bulk and export of two businesses through the full server. */
  p4OrdersList: 3077,
  /** P4.S4's order distribution (Task 6): automatic pick of a storefront order, manual reassign, B kept out. */
  p4Distribution: 3078,
  /** P4.S6's spam rules API (Task 2): rule CRUD, order and schema. */
  p4SpamRules: 3086,
  /** P4.S6's rule evaluation (Task 3): storefront submits weighed by each store's rules. */
  p4SpamRulesEval: 3087,
  /** P4.S6's rule quality hints (Task 5): a draft replayed over a store's recent orders. */
  p4SpamRulesBacktest: 3088,
  /** P4.S7's customers isolation rows: two businesses' buyers, store reach, masking, the deny matrix. */
  p4CustomersIsolation: 3089,
  /** P4.S7's customer block (ban refusal across stores, cancel of unshipped orders) and projection ordering. */
  p4CustomersBlock: 3090,
  /** Malformed request bodies: no part of one in the answer, the log, the error handlers or the spans. */
  malformedBody: 3091,
  /** P5.S1's carriers rows: two businesses' accounts, orders, batches and parcels swept over every carriers route. */
  p5CarriersIsolation: 3093,
  /** P5.S2's tracking routes swept the same way. */
  p5TrackingIsolation: 3094,
  /** P5.S3's returns and exchange routes swept the same way. */
  p5ReturnsIsolation: 3095,
  p6SimulatorIsolation: 3096,
  p6OneStockLocation: 3097,
  p6InventoryIsolation: 3098,
  p6FinanceIsolation: 3099,
  p6SoldOutProjection: 3100,
  p6StockLocationsMigration: 3101,
  p6StockEntryCorrections: 3102,
  jsonWrites: 3103,
  p4Sweep: 3104,
  websocketUpgrade: 3110,
} as const;
