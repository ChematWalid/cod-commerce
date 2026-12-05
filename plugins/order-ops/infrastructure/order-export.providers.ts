import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { ExportOrdersService } from '../application/export-orders.service';
import { OrderExportFilesAdapter } from './order-export-files.adapter';
import { OrderExportReadsAdapter } from './order-export-reads.adapter';
import { SettingsActivityAdapter } from './settings-activity.adapter';

/** The orders export (D4207): its reads and files adapters, and the use case over them and the activity adapter. */
export const ORDER_EXPORT_PROVIDERS: Provider[] = [
  OrderExportReadsAdapter,
  OrderExportFilesAdapter,
  {
    provide: ExportOrdersService,
    useFactory: (
      reads: OrderExportReadsAdapter,
      files: OrderExportFilesAdapter,
      activity: SettingsActivityAdapter,
      ids: SnowflakeIdGeneratorPort,
    ) => new ExportOrdersService({ reads, files, activity, ids }),
    inject: [OrderExportReadsAdapter, OrderExportFilesAdapter, SettingsActivityAdapter, SNOWFLAKE_ID_GENERATOR],
  },
];
