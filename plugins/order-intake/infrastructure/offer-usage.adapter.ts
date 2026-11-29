import { asOperationContext as asOffersContext, OfferUsageService, orderUsageOf } from '@cod/plugin-offers';
import { Injectable } from '@nestjs/common';
import type { IntakeScope } from '../domain/intake';
import type { OfferUsagePort, OrderUses } from '../domain/ports/intake-effects.port';
import type { OperationContext } from '../domain/ports/operation-context.port';

/**
 * {@link OfferUsagePort} over the offers' usage service (D2510): one guarded counter update per applied offer and
 * code, on the intake transaction. It enforces total limits only (per-buyer races are the phone lock's, D3405).
 */
@Injectable()
export class OffersOrderUsage implements OfferUsagePort {
  constructor(private readonly usage: OfferUsageService) {}

  async recordOrderUses(ctx: OperationContext, scope: IntakeScope, uses: OrderUses): Promise<boolean> {
    if (uses.applied.length === 0) return true;
    const { refusedOfferIds, refusedCodes } = await this.usage.recordOrderUses(
      asOffersContext(ctx),
      scope,
      orderUsageOf(uses.applied, uses.buyerOrdersBefore),
    );
    return refusedOfferIds.length === 0 && refusedCodes.length === 0;
  }
}
