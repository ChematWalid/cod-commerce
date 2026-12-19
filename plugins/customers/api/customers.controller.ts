import { requirePermission } from '@cod/plugin-rbac/guard';
import {
  customerExportQuerySchema,
  type CustomerListPage,
  customerListQuerySchema,
  CUSTOMERS_EXPORT_TRUNCATED_HEADER,
} from '@cod/shared';
import { Controller, Get, Inject, Query, Res, StreamableFile, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { stringify } from 'csv-stringify/sync';
import { CustomerListService } from '../application/customer-list.service';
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

/**
 * The business-wide customers (D4703, D4708): only customers who ordered in a store where the caller holds
 * `orders.customers.view`, phones masked without `orders.spam.view-phone` on every store. Routes without a parameter
 * come before `:id`, so `export` never reads as an id.
 */
@Controller('customers')
@UseFilters(CustomersRestFilter)
export class CustomersController {
  constructor(
    private readonly callers: CustomerCallers,
    @Inject(CustomerListService) private readonly list: CustomerListService,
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
}
