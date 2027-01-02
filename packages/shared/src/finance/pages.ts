/** The dashboard page, and its tab, where a refund is paid to a buyer. */
export const TO_GIVE_BACK_LINK = { to: '/finance/wallets', search: { tab: 'to-give-back' } } as const;

const COSTS_PATH = '/finance/costs';

/** The dashboard page, and its tab, of the costs of a business. */
export const COSTS_LINK = { to: COSTS_PATH, search: { tab: 'costs' } } as const;

/** {@link COSTS_LINK} with the form of a new cost open. */
export const ADD_COST_LINK = { to: COSTS_PATH, search: { tab: 'costs', add: 'cost' } } as const;

/** The costs that the forecast of the next `days` days leaves out: no wallet pays them. */
export const costsWithoutWalletLink = (days: string) =>
  ({ to: COSTS_PATH, search: { tab: 'costs', wallet: 'none', due: days } }) as const;

/** Where what was booked on `day` is corrected: a cost or a salary, or money spent on ads. */
export const bookedOnLink = (tab: 'costs' | 'ad-spend', day: string) =>
  ({ to: COSTS_PATH, search: { tab, from: day, to: day } }) as const;

/** The dashboard page, and its tab, of the exchange rates. */
export const RATES_LINK = { to: COSTS_PATH, search: { tab: 'rates' } } as const;
