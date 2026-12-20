import { RateLimit } from '@cod/plugin-rate-limit';
import { requirePermission } from '@cod/plugin-rbac/guard';
import {
  customerBlockBodySchema,
  type CustomerBlockView,
  customerDetailQuerySchema,
  type CustomerDetailView,
  type CustomerExportQuery,
  customerExportQuerySchema,
  type CustomerListPage,
  customerListQuerySchema,
  customerNoteBodySchema,
  type CustomerNoteView,
  CUSTOMERS_ERROR_CODES,
  CUSTOMERS_EXPORT_TRUNCATED_HEADER,
  type CustomerUnblockView,
  isSnowflake,
} from '@cod/shared';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UnsupportedMediaTypeException,
  UseFilters,
} from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { CustomerBlockService } from '../application/customer-block.service';
import { CustomerDetailService } from '../application/customer-detail.service';
import { CustomerListService } from '../application/customer-list.service';
import { isPhoneText } from '../domain/customer-record';
import { CustomerNotFoundError, CustomerPhoneSearchInQueryError } from '../domain/errors';
import { CustomerCallers } from './customer-callers';
import { customersCall, CustomersRestFilter, parsed } from './customers-rest';
import { CUSTOMERS_PERMISSIONS as P } from './permissions';

/** The export's file name: fixed, never built from merchant or buyer text; the format gives its extension. */
const dispositionOf = (extension: string): string => `attachment; filename="customers.${extension}"`;

/** The part of the HTTP response the export sets a header on. */
interface HeaderResponse {
  setHeader(name: string, value: string): void;
}

const JSON_TYPE = /^application\/json\s*(?:;|$)/iu;

/**
 * A write must say its body is JSON (415 otherwise), even one without a body: a cross-site form or a plain fetch cannot
 * send that type without a CORS preflight, so a same-site page cannot ride the session cookie (CSRF).
 */
function requireJson(contentType: string | undefined): void {
  if (!JSON_TYPE.test(contentType ?? '')) {
    throw new UnsupportedMediaTypeException({ code: CUSTOMERS_ERROR_CODES.JSON_REQUIRED });
  }
}

/** A route id; text that can name no customer reads as an unknown one (404). */
function idOf(id: string): string {
  if (!isSnowflake(id)) throw new CustomerNotFoundError();
  return id;
}

/** @throws {CustomerPhoneSearchInQueryError} for a search that is only a phone (a name with a digit stays allowed): in a URL it would land in the access logs. */
function refusePhoneInUrl<T extends { readonly search?: string }>(query: T): T {
  if (isPhoneText(query.search)) throw new CustomerPhoneSearchInQueryError();
  return query;
}

/**
 * The business-wide customers (D4703, D4708): only customers who ordered in a store where the caller holds
 * `orders.customers.view` (`.manage` to write), phones masked without `orders.spam.view-phone` on every store; any
 * other customer is 404. Routes without a parameter come before `:id`, so `export` never reads as an id.
 */
@Controller('customers')
@UseFilters(CustomersRestFilter)
export class CustomersController {
  constructor(
    private readonly callers: CustomerCallers,
    @Inject(CustomerListService) private readonly list: CustomerListService,
    @Inject(CustomerDetailService) private readonly details: CustomerDetailService,
    @Inject(CustomerBlockService) private readonly blocks: CustomerBlockService,
  ) {}

  /**
   * One offset page of customers with the total; a phone search is 400 here (use {@link searchCustomers}), and a store
   * filter outside the caller's grant is 403.
   */
  @Get()
  @requirePermission(P.view)
  customers(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<CustomerListPage> {
    return customersCall(async () =>
      this.list.list(await this.callers.of(ctx), refusePhoneInUrl(parsed(customerListQuerySchema, query))),
    );
  }

  /** The list with its query in the body, so a phone search stays out of the URL; answers as `GET /customers`. */
  @Post('search')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.view)
  searchCustomers(
    @Ctx() ctx: RequestContext,
    @Headers('content-type') type: string | undefined,
    @Body() body: unknown,
  ): Promise<CustomerListPage> {
    return customersCall(async () => {
      requireJson(type);
      return this.list.list(await this.callers.of(ctx), parsed(customerListQuerySchema, body));
    });
  }

  /**
   * The list's matches as CSV or xlsx (`format`, CSV by default), capped; the cap's cut says `x-export-truncated: true`.
   * A phone search is 400 here (use {@link exportFileFromBody}). 429 past `customers-export-ip`.
   */
  @Get('export')
  @requirePermission(P.view)
  @RateLimit('customers-export-ip')
  exportFile(
    @Ctx() ctx: RequestContext,
    @Query() query: unknown,
    @Res({ passthrough: true }) response: HeaderResponse,
  ): Promise<StreamableFile> {
    return this.exportOf(ctx, () => refusePhoneInUrl(parsed(customerExportQuerySchema, query)), response);
  }

  /** The export with its query in the body, so a phone search stays out of the URL; answers as `GET /customers/export`. */
  @Post('export')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.view)
  @RateLimit('customers-export-ip')
  exportFileFromBody(
    @Ctx() ctx: RequestContext,
    @Headers('content-type') type: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: HeaderResponse,
  ): Promise<StreamableFile> {
    const query = (): CustomerExportQuery => {
      requireJson(type);
      return parsed(customerExportQuerySchema, body);
    };
    return this.exportOf(ctx, query, response);
  }

  private exportOf(
    ctx: RequestContext,
    query: () => CustomerExportQuery,
    response: HeaderResponse,
  ): Promise<StreamableFile> {
    return customersCall(async () => {
      const { file, truncated } = await this.list.export(await this.callers.of(ctx), query());
      response.setHeader(CUSTOMERS_EXPORT_TRUNCATED_HEADER, String(truncated));
      return new StreamableFile(file.bytes, { type: file.contentType, disposition: dispositionOf(file.extension) });
    });
  }

  /** The customer's page: KPIs, its orders within the caller's order reach (paged), addresses, note and standing. */
  @Get(':id')
  @requirePermission(P.view)
  customer(@Ctx() ctx: RequestContext, @Param('id') id: string, @Query() query: unknown): Promise<CustomerDetailView> {
    return customersCall(async () => {
      const detailQuery = parsed(customerDetailQuerySchema, query);
      return this.details.detail(await this.callers.of(ctx), idOf(id), detailQuery);
    });
  }

  /** Sets the internal note (`{internalNote}`, clean text; empty clears it). */
  @Patch(':id')
  @requirePermission(P.manage)
  note(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Headers('content-type') type: string | undefined,
    @Body() body: unknown,
  ): Promise<CustomerNoteView> {
    return customersCall(async () => {
      requireJson(type);
      const note = parsed(customerNoteBodySchema, body);
      return this.details.writeNote(await this.callers.of(ctx), idOf(id), note);
    });
  }

  /**
   * Blocks the customer in every store (`{reason, alsoCancelUnshipped}`): `orders.customers.manage` plus spam's ban
   * authority (`orders.spam.manage` and `.view-phone` on every store, 403 otherwise). The ban stands whatever the
   * cancels do; the answer counts them. 429 past `customers-block-ip`, shared with the unblock.
   */
  @Post(':id/block')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.manage)
  @RateLimit('customers-block-ip')
  block(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Headers('content-type') type: string | undefined,
    @Body() body: unknown,
  ): Promise<CustomerBlockView> {
    return customersCall(async () => {
      requireJson(type);
      const block = parsed(customerBlockBodySchema, body);
      return this.blocks.block(await this.callers.of(ctx), idOf(id), block);
    });
  }

  /** Lifts the customer's ban in every store, with the same authority as the block. */
  @Post(':id/unblock')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.manage)
  @RateLimit('customers-block-ip')
  unblock(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Headers('content-type') type: string | undefined,
  ): Promise<CustomerUnblockView> {
    return customersCall(async () => {
      requireJson(type);
      return this.blocks.unblock(await this.callers.of(ctx), idOf(id));
    });
  }
}
