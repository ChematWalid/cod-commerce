import { RateLimitedFilter } from '@cod/plugin-rate-limit';
import { requirePermission } from '@cod/plugin-rbac/guard';
import {
  type CarrierAccountDetails,
  carrierAccountCreateSchema,
  carrierAccountUpdateSchema,
  type CarrierCatalogueView,
  carrierRefundRatesSchema,
  CARRIER_ROUTES as R,
} from '@cod/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  UseFilters,
} from '@nestjs/common';
import { Ctx, LanguageCode, type RequestContext } from '@vendure/core';
import { AccountViewsService } from '../application/account-views.service';
import { CarrierAccountsService } from '../application/accounts.service';
import { CarrierCatalogueService } from '../application/catalogue.service';
import { EVERY_STORE_GATE, type EveryStoreGate } from '../application/gates';
import { CarrierThrottle } from './carrier-throttle';
import { CarriersRestErrorFilter } from './error-mapping';
import { CARRIERS_PERMISSIONS as P } from './permissions';
import { parseBody, scopeOf } from './request-body';

/**
 * The business's carrier accounts (D5102 to D5106) over REST, for every client (ADR 0017). No answer holds a
 * credential's value. Another business's account id is 404.
 */
@Controller()
@UseFilters(CarriersRestErrorFilter, RateLimitedFilter)
export class CarrierAccountsController {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly catalogue: CarrierCatalogueService,
    private readonly accounts: CarrierAccountsService,
    private readonly views: AccountViewsService,
    @Inject(EVERY_STORE_GATE) private readonly gate: EveryStoreGate<RequestContext>,
    private readonly throttle: CarrierThrottle,
  ) {}

  /** Every carrier family and system; declared before `:id`, so `catalogue` is never an id. */
  @Get(R.catalogue)
  @requirePermission(P.view)
  systems(@Ctx() ctx: RequestContext): Promise<CarrierCatalogueView> {
    return this.catalogue.view(scopeOf(ctx));
  }

  /** The connected accounts, oldest first. */
  @Get(R.accounts)
  @requirePermission(P.view)
  async list(@Ctx() ctx: RequestContext): Promise<readonly CarrierAccountDetails[]> {
    return this.views.list(scopeOf(ctx), await this.gate.holds(ctx, P.edit));
  }

  /** Connects an account; 400 names the refused form fields, 422 says the carrier refused the credentials, 429 too many tries. */
  @Post(R.accounts)
  @HttpCode(HttpStatus.CREATED)
  @requirePermission(P.connect)
  async connect(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<CarrierAccountDetails> {
    await this.gate.assertHolds(ctx, P.connect);
    const input = parseBody(carrierAccountCreateSchema, body);
    await this.throttle.spendCredentialCheck(scopeOf(ctx));
    const language = ctx.languageCode === LanguageCode.en ? 'en' : 'ar';
    return this.view(ctx, await this.accounts.connect(scopeOf(ctx), input, language));
  }

  /** One account. */
  @Get(R.account)
  @requirePermission(P.view)
  get(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<CarrierAccountDetails> {
    return this.view(ctx, id);
  }

  /** Edits an account; an omitted field keeps its stored value. 409: someone else saved it meanwhile; 429: too many tries. */
  @Patch(R.account)
  @requirePermission(P.edit)
  async update(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<CarrierAccountDetails> {
    await this.gate.assertHolds(ctx, P.edit);
    const input = parseBody(carrierAccountUpdateSchema, body);
    if (input.fields !== undefined) await this.throttle.spendCredentialCheck(scopeOf(ctx));
    await this.accounts.update(scopeOf(ctx), id, input);
    return this.view(ctx, id);
  }

  /** Removes an account and its credentials; 409 while orders are being dispatched with it or a fee group names it. */
  @Delete(R.account)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(P.delete)
  async delete(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<void> {
    await this.gate.assertHolds(ctx, P.delete);
    await this.accounts.delete(scopeOf(ctx), id);
  }

  /** Sets what the carrier bills for a returned parcel; null means the business default (D5106). */
  @Put(R.refundRates)
  @requirePermission(P.edit)
  async refundRates(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<CarrierAccountDetails> {
    await this.gate.assertHolds(ctx, P.edit);
    await this.accounts.setRefundRates(scopeOf(ctx), id, parseBody(carrierRefundRatesSchema, body));
    return this.view(ctx, id);
  }

  /** Asks for the account's prices to be read again within a minute; 422 for a carrier that gives none, 429 too often. */
  @Post(R.priceSync)
  @HttpCode(HttpStatus.ACCEPTED)
  @requirePermission(P.edit)
  async syncPrices(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<CarrierAccountDetails> {
    await this.gate.assertHolds(ctx, P.edit);
    await this.throttle.spendPriceSync(scopeOf(ctx), id);
    await this.accounts.requestPriceSync(scopeOf(ctx), id);
    return this.view(ctx, id);
  }

  private async view(ctx: RequestContext, id: string): Promise<CarrierAccountDetails> {
    return this.views.get(scopeOf(ctx), id, await this.gate.holds(ctx, P.edit));
  }
}
