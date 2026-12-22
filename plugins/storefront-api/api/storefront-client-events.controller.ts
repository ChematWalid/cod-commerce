import { RateLimit } from '@cod/plugin-rate-limit';
import { StorefrontScoped } from '@cod/plugin-tenancy';
import { STOREFRONT_CLIENT_EVENTS } from '@cod/shared';
import { BadRequestException, Body, Controller, HttpCode, HttpStatus, Inject, Post, UseFilters } from '@nestjs/common';
import { Allow, Permission } from '@vendure/core';
import { z } from 'zod';
import { STOREFRONT_SIGNALS } from '../application/tokens';
import type { StorefrontSignalsPort } from '../domain/ports/storefront-signals.port';
import { StorefrontErrorFilter } from './error-mapping';

const clientEventSchema = z.strictObject({ event: z.enum(STOREFRONT_CLIENT_EVENTS) });

/**
 * A buyer's browser says a checkout step failed (#554): `POST /store/client-events` `{ event }`, signed by the
 * storefront like every `/store` route. Public and rate limited; it reads and stores nothing, and any other body
 * field is a 400, so no buyer data can arrive with it. Answers an empty 204.
 */
@Controller('store')
@StorefrontScoped()
@UseFilters(StorefrontErrorFilter)
export class StorefrontClientEventsController {
  constructor(@Inject(STOREFRONT_SIGNALS) private readonly signals: StorefrontSignalsPort) {}

  @Post('client-events')
  @Allow(Permission.Public)
  @RateLimit('storefront-client-event-ip')
  @HttpCode(HttpStatus.NO_CONTENT)
  report(@Body() body: unknown): void {
    const parsed = clientEventSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    this.signals.clientIssue(parsed.data.event);
  }
}
