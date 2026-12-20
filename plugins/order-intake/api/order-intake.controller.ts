import type { ClientRequest } from '@cod/plugin-rate-limit';
import { StorefrontCtx, StorefrontScoped, StorefrontStoreRefusedError, storefrontStoreOf } from '@cod/plugin-tenancy';
import { type PublicOrderAccepted, QUOTE_MISMATCH_CODE, QUOTE_USED_CODE } from '@cod/shared';
import { Body, Controller, Header, HttpCode, HttpStatus, Inject, Post, Req, UseFilters } from '@nestjs/common';
import { Allow, Permission, type RequestContext } from '@vendure/core';
import { parseIntakeDraft } from '../application/intake-draft';
import { IntakeSpoolService } from '../application/intake-spool.service';
import { INTAKE_REFUSED_CODE, INTAKE_CACHE_CONTROL } from '../domain/constants';
import type { IntakeClient, IntakeResult } from '../domain/intake';
import { INTAKE_SUBMIT_METER, type IntakeSubmitMeter } from '../domain/ports/intake-submit-meter.port';
import { asOperationContext } from '../domain/ports/operation-context.port';
import { IntakeAnswer, IntakeErrorFilter } from './intake-error-mapping';

/** The 201 body of an intake, or the non-201 answer thrown for the filter to write. */
function answerOf(result: IntakeResult): PublicOrderAccepted {
  switch (result.kind) {
    case 'accepted':
    case 'held':
      return result.answer;
    case 'mismatch':
      throw new IntakeAnswer(HttpStatus.CONFLICT, { code: QUOTE_MISMATCH_CODE, quote: result.quote });
    case 'used':
      throw new IntakeAnswer(HttpStatus.CONFLICT, { code: QUOTE_USED_CODE });
    case 'refused':
      throw new IntakeAnswer(HttpStatus.FORBIDDEN, { code: INTAKE_REFUSED_CODE });
    case 'spooled':
      throw new IntakeAnswer(HttpStatus.ACCEPTED, { status: 'received' });
  }
}

/**
 * The signed client of `request` (D3444). The store guard already required the internal signature, so an unsigned
 * request is refused like any other store refusal rather than counted under no signer.
 */
function intakeClientOf(request: ClientRequest): IntakeClient {
  const signed = request.internalAuth;
  if (signed === undefined) throw new StorefrontStoreRefusedError();
  return { ip: signed.clientIp ?? null, signer: signed.kid };
}

/**
 * The storefront's order submit (P3.S4, #322), under `/store`, which the internal-only middleware signs (D111): it
 * runs as the signed, active store and never reads a store or business from the body (D3401). Public: buyers have no
 * session. Never rate limited with a 429: an over-limit intake is held instead (ADR 0008 L40, D3410).
 */
@Controller('store')
@StorefrontScoped()
@UseFilters(IntakeErrorFilter)
export class OrderIntakeController {
  constructor(
    private readonly intake: IntakeSpoolService,
    @Inject(INTAKE_SUBMIT_METER) private readonly signals: IntakeSubmitMeter,
  ) {}

  /**
   * Places a COD order from a quoted draft: 201 with the pending order, 409 `QUOTE_MISMATCH` with a fresh quote, 409
   * `QUOTE_USED`, 400 `order.invalid-draft`, an empty 404 for a refused store, 202 `{ status: 'received' }` when
   * Postgres is unreachable and the spool kept it, or an empty 503 when it cannot (D3424).
   */
  @Post('orders')
  @Allow(Permission.Public)
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', INTAKE_CACHE_CONTROL)
  async placeOrder(
    @StorefrontCtx() ctx: RequestContext,
    @Req() request: ClientRequest,
    @Body() body: unknown,
  ): Promise<PublicOrderAccepted> {
    const receivedAt = new Date();
    const { businessId, storeId } = storefrontStoreOf(ctx);
    const draft = parseIntakeDraft(body);
    // Read before the measured call: an unsigned request is a store refusal (404), not an intake that failed.
    const client = intakeClientOf(request);
    const result = await this.signals.measure(() =>
      this.intake.accept(asOperationContext(ctx), { businessId, storeId }, draft, {
        client,
        receivedAt,
        ...(draft.turnstileToken === undefined ? {} : { turnstileToken: draft.turnstileToken }),
      }),
    );
    return answerOf(result);
  }
}
