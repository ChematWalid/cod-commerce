import { RateLimit } from '@cod/plugin-rate-limit';
import { StorefrontCtx, StorefrontScoped, storefrontStoreOf } from '@cod/plugin-tenancy';
import { Body, Controller, Header, HttpCode, HttpStatus, Post, UseFilters } from '@nestjs/common';
import { Allow, Permission, type RequestContext } from '@vendure/core';
import { VisitorService } from '../application/visitor.service';
import { INTAKE_CACHE_CONTROL } from '../domain/constants';
import type { VisitorKind } from '../domain/visitor';
import { IntakeErrorFilter } from './intake-error-mapping';

/**
 * The storefront's visitor tracking (D3417, D3423), under `/store`, which the internal-only middleware signs (D111): it
 * runs as the signed, active store and never reads a store or business from the body (D3401). Public: buyers have no
 * session. Each route answers an empty 204, 400 `visitor.invalid-body`, 429 with `Retry-After` (D3410: device 30 page
 * views or 6 beacons a minute, 1200 calls a minute per signed buyer address or per signer and store, and the store's
 * own cap; all fail open), or an empty 404 for a refused store. Nothing touches the database on the buyer's request:
 * the hit goes to the Valkey buffer, which drops it while Valkey is down and still answers 204.
 */
@Controller('store')
@StorefrontScoped()
@UseFilters(IntakeErrorFilter)
export class VisitorsController {
  constructor(private readonly visitors: VisitorService) {}

  /** One page view of a device, with where its session came from. */
  @Post('visitors/track')
  @Allow(Permission.Public)
  @RateLimit('storefront-visitor-ip')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', INTAKE_CACHE_CONTROL)
  async track(@StorefrontCtx() ctx: RequestContext, @Body() body: unknown): Promise<void> {
    await this.record('track', ctx, body);
  }

  /** A device is still on the store: it stays in the live count for another minute. */
  @Post('live/beacon')
  @Allow(Permission.Public)
  @RateLimit('storefront-visitor-ip')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', INTAKE_CACHE_CONTROL)
  async beacon(@StorefrontCtx() ctx: RequestContext, @Body() body: unknown): Promise<void> {
    await this.record('beacon', ctx, body);
  }

  private async record(kind: VisitorKind, ctx: RequestContext, body: unknown): Promise<void> {
    const at = new Date();
    const { businessId, storeId } = storefrontStoreOf(ctx);
    await this.visitors.record(kind, { businessId, storeId }, body, at);
  }
}
