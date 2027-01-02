/** The dashboard page, and its tab, where a refund is paid to a buyer. */
export const TO_GIVE_BACK_LINK = { to: '/finance/wallets', search: { tab: 'to-give-back' } } as const;

const COSTS_PATH = '/finance/costs';

/** The dashboard page, and its tab, of the costs of a business. */
export const COSTS_LINK = { to: COSTS_PATH, search: { tab: 'costs' } } as const;
