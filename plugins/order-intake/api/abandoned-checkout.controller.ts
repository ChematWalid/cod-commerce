import { RateLimit } from '@cod/plugin-rate-limit';
import { StorefrontCtx, StorefrontScoped, storefrontStoreOf } from '@cod/plugin-tenancy';
import type { AbandonedCheckoutAnswered } from '@cod/shared';
import { Body, Controller, Header, HttpCode, HttpStatus, Post, UseFilters } from '@nestjs/common';
import { Allow, Permission, type RequestContext } from '@vendure/core';
import { AbandonedCheckoutService } from '../application/abandoned-checkout.service';
import { INTAKE_CACHE_CONTROL } from '../domain/constants';
import { asOperationContext } from '../domain/ports/operation-context.port';
import { IntakeErrorFilter } from './intake-error-mapping';

/** The one public answer of a send, whatever the row's state (D3466). */
const ABANDONED_ANSWER: AbandonedCheckoutAnswered = { status: 'abandoned' };

/**
 * The storefront's abandoned checkout (D3422), under `/store`, which the internal-only middleware signs (D111): it runs
 * as the signed, active store and never reads a store or business from the body (D3401). Public: buyers have no
 * session. Limited to 30 sends a minute per signed buyer address (`storefront-abandoned`, or per signer and store when
 * the storefront named no address; fails open), and every valid send spends a token of its store's own bucket
 * (`storefront-abandoned-store-all`, which keeps limiting from memory during an outage, D3471). The answer is always
 * `{ status: 'abandoned' }`, so it never tells whether the phone ordered (D3466).
 */
@Controller('store')
@StorefrontScoped()
@UseFilters(IntakeErrorFilter)
export class AbandonedCheckoutController {
  constructor(private readonly abandoned: AbandonedCheckoutService) {}

  /**
   * Upserts the form of a device and phone: 200 `{ status: 'abandoned' }`, 400 `abandoned.invalid-body`, 429 with
   * `Retry-After`, or an empty 404 for a refused store.
   */
  @Post('abandoned-checkouts')
  @Allow(Permission.Public)
  @RateLimit('storefront-abandoned')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', INTAKE_CACHE_CONTROL)
  async upsert(@StorefrontCtx() ctx: RequestContext, @Body() body: unknown): Promise<AbandonedCheckoutAnswered> {
    const at = new Date();
    const { businessId, storeId } = storefrontStoreOf(ctx);
    await this.abandoned.upsert(asOperationContext(ctx), { businessId, storeId }, body, at);
    return ABANDONED_ANSWER;
  }
}
