export const WALLET_NAME_MAX = 80;
export const FINANCE_NOTE_MAX = 500;
/** The most one typed amount may be, in the currency's smallest used unit. */
export const FINANCE_AMOUNT_MAX = 1_000_000_000_000;
export const LEDGER_PAGE_SIZE = 20;
export const LEDGER_PAGE_MAX = 100;
export const LEDGER_FILTER_MAX_VALUES = 50;
export const LEDGER_CURSOR_MAX_LENGTH = 200;
/** The most orders one collection leaves out by name, or names in one difference. */
export const COLLECTION_ORDER_IDS_MAX = 500;
export const HELD_KEY_MAX_LENGTH = 100;
export const EXPENSE_NAME_MAX = 80;
/** The first day money can be booked on or asked about. */
export const EARLIEST_FINANCE_DAY = '2000-01-01';
/** How many days back a new cost may start, or ad spend have been paid. */
export const COST_BACKDATE_DAYS_MAX = 366;
/** The most ads of one product that are listed, those with the most orders. */
export const ADS_LISTED_MAX = 100;
export const DZD_PER_100_MAX = 100_000_000;
