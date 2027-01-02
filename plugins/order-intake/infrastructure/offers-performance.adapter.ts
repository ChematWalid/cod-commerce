import {
  OFFER_PERFORMANCE_SOURCE_REGISTRAR,
  type OfferPerformanceRegistrar,
  type OfferPerformanceSource,
  type OperationContext as OffersOperationContext,
  type StoreScope as OffersStoreScope,
} from '@cod/plugin-offers';
import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { OfferPerformance } from '@cod/shared';
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { asOperationContext } from '../domain/ports/operation-context.port';
import { CodOrderEntity } from './cod-order.entity';
import { offerFiguresQuery, type OfferFiguresRow } from './offer-figures.sql';
import { requestScope } from './request-context';

@Injectable()
export class OffersPerformanceAdapter implements OfferPerformanceSource, OnApplicationBootstrap {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(OFFER_PERFORMANCE_SOURCE_REGISTRAR) private readonly registrar: OfferPerformanceRegistrar,
  ) {
    this.orders = repositories.for(CodOrderEntity);
  }

  onApplicationBootstrap(): void {
    this.registrar.register(this);
  }

  async performanceOf(
    ctx: OffersOperationContext,
    scope: OffersStoreScope,
    offerIds: readonly string[],
  ): Promise<ReadonlyMap<string, OfferPerformance>> {
    const asked = { storeId: scope.storeId, offerIds };
    const rows = await offerFiguresQuery(
      requestScope(asOperationContext(ctx), scope),
      this.orders,
      asked,
    ).getRawMany<OfferFiguresRow>();
    return new Map(
      rows.map(({ offerId, orders, deliveredRevenue, discountGiven }) => [
        offerId,
        {
          orders: Number(orders),
          deliveredRevenue: Number(deliveredRevenue),
          discountGiven: Number(discountGiven),
        },
      ]),
    );
  }
}
