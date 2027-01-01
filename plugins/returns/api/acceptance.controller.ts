import { requireAnyPermission, RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  type AcceptanceForm,
  type AcceptanceQuote,
  acceptanceQuoteBodySchema,
  clearAcceptanceBodySchema,
  recordAcceptanceBodySchema,
  type RecordedAcceptance,
  RETURN_ERROR_CODES as C,
  RETURN_ROUTES as R,
} from '@cod/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { AcceptanceFormService } from '../application/acceptance-form.service';
import { AcceptanceService } from '../application/acceptance.service';
import { ReturnRefusalError } from '../domain/errors';
import { ReturnsRestErrorFilter } from './error-mapping';
import { RETURNS_PERMISSIONS as P } from './permissions';
import { idOf } from './return-id';

interface BodySchema<Body> {
  safeParse(body: unknown): { readonly success: true; readonly data: Body } | { readonly success: false };
}

function parsed<Body>(schema: BodySchema<Body>, body: unknown): Body {
  const read = schema.safeParse(body);
  if (!read.success) throw new ReturnRefusalError(C.INVALID_INPUT);
  return read.data;
}

@Controller()
@RequireJson()
@UseFilters(ReturnsRestErrorFilter)
export class AcceptanceController {
  constructor(
    private readonly acceptances: AcceptanceService<RequestContext>,
    private readonly forms: AcceptanceFormService<RequestContext>,
  ) {}

  @Get(R.acceptance)
  @requireAnyPermission(P.recordAcceptance, P.correctAcceptance)
  form(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<AcceptanceForm> {
    return this.forms.form(ctx, idOf(id));
  }

  @Post(R.acceptanceQuote)
  @HttpCode(HttpStatus.OK)
  @requireAnyPermission(P.recordAcceptance, P.correctAcceptance)
  quote(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<AcceptanceQuote> {
    const orderId = idOf(id);
    return this.forms.quote(ctx, orderId, parsed(acceptanceQuoteBodySchema, body));
  }

  @Put(R.acceptance)
  @requireAnyPermission(P.recordAcceptance, P.correctAcceptance)
  record(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<RecordedAcceptance> {
    const orderId = idOf(id);
    return this.acceptances.record(ctx, orderId, parsed(recordAcceptanceBodySchema, body));
  }

  @Post(R.acceptanceUndo)
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.correctAcceptance)
  undo(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<RecordedAcceptance> {
    const orderId = idOf(id);
    return this.acceptances.undo(ctx, orderId, parsed(clearAcceptanceBodySchema, body));
  }
}
