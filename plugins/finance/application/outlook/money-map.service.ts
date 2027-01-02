import type { CarrierCashView, MoneyMapView, TenantScope } from '@cod/shared';
import { NO_MONEY } from '../../domain/constants';
import type { HeldCash } from '../../domain/ports/held-cash.port';
import type { StockValue } from '../../domain/ports/stock-value.port';
import type { HeldCashService } from '../collections/held-cash.service';
import type { WalletViews } from '../wallets/wallet-views.service';

export interface MoneyMapPorts {
  readonly carriers: Pick<HeldCashService, 'summary'>;
  readonly cash: Pick<HeldCash, 'onTheRoad'>;
  readonly stock: StockValue;
  readonly wallets: Pick<WalletViews, 'all'>;
}

export interface MoneyMapSight {
  readonly seesCarrierCash: boolean;
  readonly seesBuyPrices: boolean;
  readonly seesBalances: boolean;
}

type Last = NonNullable<CarrierCashView['lastCollection']>;

const isLater = (one: Last, other: Last): boolean =>
  one.occurredAt === other.occurredAt ? BigInt(one.id) > BigInt(other.id) : one.occurredAt > other.occurredAt;

const newest = (carriers: readonly CarrierCashView[]): CarrierCashView['lastCollection'] =>
  carriers
    .map(({ lastCollection }) => lastCollection)
    .reduce((last, one) => (last === null || (one !== null && isLater(one, last)) ? one : last), null);

export class MoneyMapService {
  constructor(private readonly ports: MoneyMapPorts) {}

  async view(tx: TenantScope, sight: MoneyMapSight, now: Date): Promise<MoneyMapView> {
    const cash = sight.seesCarrierCash ? await this.carrierCash(tx, now) : null;
    const stock = sight.seesBuyPrices ? await this.ports.stock.inStock(tx) : null;
    return {
      ...(cash !== null && {
        atCarriers: String(cash.atCarriers),
        onTheRoad: String(cash.onTheRoad),
        lastCollection: cash.lastCollection,
      }),
      ...(stock !== null && { inStock: String(stock.value), unitsWithoutPrice: stock.unitsWithoutPrice }),
      ...(cash !== null && stock !== null && { workingMoney: String(cash.atCarriers + cash.onTheRoad + stock.value) }),
      ...(sight.seesBalances && { wallets: (await this.ports.wallets.all(tx, true)).wallets }),
    };
  }

  private async carrierCash(scope: TenantScope, now: Date) {
    const { carriers } = await this.ports.carriers.summary(scope, now);
    const { amount } = await this.ports.cash.onTheRoad(scope);
    return {
      atCarriers: carriers.reduce((sum, { balance }) => sum + BigInt(balance), NO_MONEY),
      onTheRoad: BigInt(amount),
      lastCollection: newest(carriers),
    };
  }
}
