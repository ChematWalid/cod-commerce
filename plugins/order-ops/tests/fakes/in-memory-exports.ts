import type { ImportFormat, OrderListQuery } from '@cod/shared';
import type { OrderExportCell, OrderExportSource } from '../../domain/order-export';
import type {
  NewOrderExportJob,
  OrderExportFile,
  OrderExportFileRef,
  OrderExportFilesPort,
  OrderExportJob,
  OrderExportJobsPort,
  OrderExportPage,
  OrderExportReadsPort,
} from '../../domain/ports/order-export.port';

/** The `index`-th of a seeded run of orders, newest first. */
export const sourceOf = (index: number): OrderExportSource => ({
  orderNumber: `#${String(index).padStart(8, '0')}`,
  createdAt: new Date(Date.UTC(2026, 10, 1, 0, 0, index)),
  status: 'Confirmed',
  customerName: `Buyer ${String(index)}`,
  phoneE164: '+213555123456',
  wilayaName: 'Alger',
  communeName: 'Bab Ezzouar',
  address: null,
  deliveryType: 'home',
  itemCount: 1,
  subtotal: 2_000,
  discountTotal: 0,
  total: 2_400,
  collect: 2_400,
  refusedUnits: 0,
  offers: [],
});

/** An export read port over `rows`, keyset by position (the cursor is the next index); records every call. */
export class FakeExportReads implements OrderExportReadsPort<string> {
  readonly pages: OrderListQuery[] = [];
  readonly counted: { storeIds: readonly string[] | undefined; cap: number }[] = [];
  stillAllowed = true;

  constructor(
    private readonly rows: readonly OrderExportSource[],
    private readonly count: number,
  ) {}

  countUpTo(_ctx: string, query: OrderListQuery, cap: number): Promise<number> {
    this.counted.push({ storeIds: query.storeIds, cap });
    return Promise.resolve(Math.min(this.count, cap));
  }

  carrierNames(): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map());
  }

  mayStillExport(): Promise<boolean> {
    return Promise.resolve(this.stillAllowed);
  }

  page(_ctx: string, query: OrderListQuery): Promise<OrderExportPage> {
    this.pages.push(query);
    const from = query.after === undefined || Number.isNaN(Number(query.after)) ? 0 : Number(query.after);
    const to = from + (query.limit ?? this.rows.length);
    return Promise.resolve({
      rows: this.rows.slice(from, to),
      endCursor: String(to),
      hasNextPage: to < this.rows.length,
    });
  }
}

/** Export rows in memory; records each row created and each move as `<move>:<id>[:<detail>]`. */
export class FakeExportJobs implements OrderExportJobsPort<string> {
  readonly created: NewOrderExportJob[] = [];
  readonly moves: string[] = [];
  endedMeanwhile = false;

  constructor(private readonly rows: readonly OrderExportJob[] = []) {}

  create(ctx: string, job: NewOrderExportJob): Promise<void> {
    this.created.push(job);
    this.moves.push(`create:${job.status}:${ctx}`);
    return Promise.resolve();
  }

  byId(_ctx: string, id: string): Promise<OrderExportJob | undefined> {
    return Promise.resolve(this.rows.find((row) => row.id === id));
  }

  markRunning(_ctx: string, id: string): Promise<void> {
    this.moves.push(`running:${id}`);
    return Promise.resolve();
  }

  finish(ctx: string, id: string, done: { readonly rowCount: number }): Promise<boolean> {
    this.moves.push(`done:${id}:${String(done.rowCount)}:${ctx}`);
    return Promise.resolve(!this.endedMeanwhile);
  }

  fail(_ctx: string, id: string, failure: { readonly errorCode: string }): Promise<boolean> {
    this.moves.push(`failed:${id}:${failure.errorCode}`);
    return Promise.resolve(!this.endedMeanwhile);
  }
}

/** Export files kept in memory; records what was written, stored and signed. */
export class FakeExportFiles implements OrderExportFilesPort<string> {
  written: { header: readonly string[]; rows: readonly (readonly OrderExportCell[])[] } | undefined;
  readonly stored: OrderExportFileRef[] = [];
  download: { name: string; format: ImportFormat } | undefined;

  write(
    format: ImportFormat,
    header: readonly string[],
    rows: readonly (readonly OrderExportCell[])[],
  ): Promise<OrderExportFile> {
    this.written = { header, rows };
    return Promise.resolve({ bytes: new Uint8Array([1]), contentType: `type/${format}`, extension: format });
  }

  store(_ctx: string, ref: OrderExportFileRef): Promise<void> {
    this.stored.push(ref);
    return Promise.resolve();
  }

  downloadUrl(
    _ctx: string,
    _ref: OrderExportFileRef,
    download: { name: string; format: ImportFormat },
  ): Promise<string> {
    this.download = download;
    return Promise.resolve('https://bucket.test/signed');
  }
}
