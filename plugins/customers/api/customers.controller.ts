import { requirePermission } from '@cod/plugin-rbac/guard';
import {
  customerBlockBodySchema,
  type CustomerBlockView,
  customerDetailQuerySchema,
  type CustomerDetailView,
  customerExportQuerySchema,
  type CustomerListPage,
  customerListQuerySchema,
  customerNoteBodySchema,
  type CustomerNoteView,
  CUSTOMERS_EXPORT_TRUNCATED_HEADER,
  type CustomerUnblockView,
  isSnowflake,
} from '@cod/shared';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UseFilters,
} from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { stringify } from 'csv-stringify/sync';
import { CustomerBlockService } from '../application/customer-block.service';
import { CustomerDetailService } from '../application/customer-detail.service';
import { CustomerListService } from '../application/customer-list.service';
import { CustomerNotFoundError } from '../domain/errors';
import { CustomerCallers } from './customer-callers';
import { customersCall, CustomersRestFilter, parsed } from './customers-rest';
import { CUSTOMERS_PERMISSIONS as P } from './permissions';

/** The type of the export, which Excel opens as UTF-8 thanks to its byte order mark. */
const CSV_CONTENT_TYPE = 'text/csv; charset=utf-8';
/** The export's file name: fixed, never built from merchant or buyer text. */
const CSV_DISPOSITION = 'attachment; filename="customers.csv"';
/** csv-stringify quotes the whole CRLF delimiter only; a lone LF or CR would split the record in a line reader. */
const LINE_BREAK = /[\r\n]/u;

/** The part of the HTTP response the export sets a header on. */
interface HeaderResponse {
  setHeader(name: string, value: string): void;
}

/** A route id; text that can name no customer reads as an unknown one (404). */
function idOf(id: string): string {
  if (!isSnowflake(id)) throw new CustomerNotFoundError();
  return id;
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

  /** One offset page of customers with the total; 403 for a store filter outside the caller's grant. */
  @Get()
  @requirePermission(P.view)
  customers(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<CustomerListPage> {
    return customersCall(async () =>
      this.list.list(await this.callers.of(ctx), parsed(customerListQuerySchema, query)),
    );
  }

  /** The list's matches as CSV, capped; the cap's cut says `x-export-truncated: true`. */
  @Get('export')
  @requirePermission(P.view)
  exportCsv(
    @Ctx() ctx: RequestContext,
    @Query() query: unknown,
    @Res({ passthrough: true }) response: HeaderResponse,
  ): Promise<StreamableFile> {
    return customersCall(async () => {
      const file = await this.list.export(await this.callers.of(ctx), parsed(customerExportQuerySchema, query));
      response.setHeader(CUSTOMERS_EXPORT_TRUNCATED_HEADER, String(file.truncated));
      const text = stringify([...file.records], { bom: true, record_delimiter: 'windows', quoted_match: LINE_BREAK });
      return new StreamableFile(Buffer.from(text, 'utf8'), { type: CSV_CONTENT_TYPE, disposition: CSV_DISPOSITION });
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
  note(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<CustomerNoteView> {
    return customersCall(async () => {
      const note = parsed(customerNoteBodySchema, body);
      return this.details.writeNote(await this.callers.of(ctx), idOf(id), note);
    });
  }

  /**
   * Blocks the customer in every store (`{reason, alsoCancelUnshipped}`): `orders.customers.manage` plus spam's ban
   * authority (`orders.spam.manage` and `.view-phone` on every store, 403 otherwise). The ban stands whatever the
   * cancels do; the answer counts them.
   */
  @Post(':id/block')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.manage)
  block(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<CustomerBlockView> {
    return customersCall(async () => {
      const block = parsed(customerBlockBodySchema, body);
      return this.blocks.block(await this.callers.of(ctx), idOf(id), block);
    });
  }

  /** Lifts the customer's ban in every store, with the same authority as the block. */
  @Post(':id/unblock')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.manage)
  unblock(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<CustomerUnblockView> {
    return customersCall(async () => this.blocks.unblock(await this.callers.of(ctx), idOf(id)));
  }
}
