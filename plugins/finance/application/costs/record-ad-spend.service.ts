import { COST_BACKDATE_DAYS_MAX, daysAfter, PLATFORM_CURRENCY_CODE } from '@cod/shared';
import type { NewAdSpend } from '../../domain/costs/ad-spend';
import { nowOrStartOf, todayOf } from '../../domain/costs/business-day';
import { AdNotOfProductError, AdSpendTooOldError, RateMissingError } from '../../domain/costs/cost-errors';
import { DateInFutureError } from '../../domain/dues/due-errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import { once, type Operation, type OperationRequest } from '../once';
import { type CostPorts, requireCostScope, requirePayingWallet } from './cost-ports';
import { startOfRate } from './rate-rights';

function requireDayToRecord(day: string, today: string): void {
  if (day > today) throw new DateInFutureError();
  if (day < daysAfter(today, -COST_BACKDATE_DAYS_MAX)) throw new AdSpendTooOldError();
}

export class RecordAdSpendService {
  constructor(private readonly ports: CostPorts) {}

  record(caller: FinanceCaller, spend: NewAdSpend, request: OperationRequest): Promise<Operation> {
    const { adSpends, ledger, keys, activity } = this.ports;
    const { scope, actorId } = caller;
    return once(keys, scope, request, async () => {
      const now = new Date();
      const { walletId, amount, currency, spentOn, storeId, note } = spend;
      requireDayToRecord(spentOn, todayOf(now));
      await requireCostScope(this.ports, scope, spend);
      await this.requireAdOfProduct(caller, spend);
      await this.requireRate(caller, spend);
      await requirePayingWallet(this.ports, scope, walletId, currency);
      const groupId = await adSpends.insert(scope, { ...spend, actorId });
      if (walletId !== null) {
        await ledger.postToOpenWallet(scope, {
          ...{ walletId, type: 'ad-spend', amount: -amount, currency, groupId, actorId, note: note ?? undefined },
          ...{ occurredAt: nowOrStartOf(spentOn, now), storeId: storeId ?? undefined },
        });
      }
      await activity.record(caller, 'ad-spend-recorded', groupId);
      return groupId;
    });
  }

  private async requireAdOfProduct({ scope }: FinanceCaller, { productId, adId }: NewAdSpend): Promise<void> {
    if (productId === null || adId === null) return;
    const ads = await this.ports.ads.of(scope, productId);
    if (!ads.some((ad) => ad.adId === adId)) throw new AdNotOfProductError();
  }

  private async requireRate({ scope }: FinanceCaller, { currency, spentOn }: NewAdSpend): Promise<void> {
    if (currency === PLATFORM_CURRENCY_CODE) return;
    if (await this.ports.rates.isKnownOn(scope, currency, spentOn)) return;
    throw new RateMissingError((await startOfRate(this.ports, scope, { currency, validFrom: spentOn })).rights);
  }
}
