import type { CarrierCashView } from './collections';
import type { WalletView } from './wallets';

/** Where a business's money is now, in whole DZD as decimal text; a field its reader may not see is absent. */
export interface MoneyMapView {
  /** What the carriers hold less what you owe them; below 0 you owe them more. */
  readonly atCarriers?: string;
  readonly onTheRoad?: string;
  /** Counted goods at their buy price, those of open orders included. */
  readonly inStock?: string;
  /** Units left out of `inStock`, as nobody gave their buy price. */
  readonly unitsWithoutPrice?: number;
  /** `atCarriers`, `onTheRoad` and `inStock` together. */
  readonly workingMoney?: string;
  readonly wallets?: readonly WalletView[];
  readonly lastCollection?: CarrierCashView['lastCollection'];
}
