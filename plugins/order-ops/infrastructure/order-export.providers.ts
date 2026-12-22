import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { ORDER_OPS_METER, type OrderOpsMeter } from '../domain/ports/order-ops-meter.port';
import { ExportOrdersService } from '../application/export-orders.service';
import { OrderExportStatusService } from '../application/order-export-status.service';
import { RunOrderExportService } from '../application/run-order-export.service';
import { ExportActorAccess } from './export-actor-access';
import { ExportCarrierNames } from './export-carrier-names';
import { OrderExportFilesAdapter } from './order-export-files.adapter';
import { OrderExportJobScan } from './order-export-job.scan';
import { OrderExportJobStore } from './order-export-job.store';
import { OrderExportQueue } from './order-export.queue';
import { OrderExportReadsAdapter } from './order-export-reads.adapter';
import { OrderExportReconcileSource } from './order-export.reconcile-source';
import { OrderExportRegistration } from './order-export.registration';
import { OrderExportUnitOfWorkAdapter } from './order-export.unit-of-work';
import { SettingsActivityAdapter } from './settings-activity.adapter';

type Reads = OrderExportReadsAdapter;
type Files = OrderExportFilesAdapter;
type Jobs = OrderExportJobStore;
type Units = OrderExportUnitOfWorkAdapter;
type Activity = SettingsActivityAdapter;

/**
 * The orders export (D4207): its adapters, the request's use case, the worker's and the status read, and the
 * registration of its job kind and reconcile source.
 */
export const ORDER_EXPORT_PROVIDERS: Provider[] = [
  ExportActorAccess,
  ExportCarrierNames,
  OrderExportReadsAdapter,
  OrderExportFilesAdapter,
  OrderExportJobStore,
  OrderExportJobScan,
  OrderExportQueue,
  OrderExportUnitOfWorkAdapter,
  OrderExportReconcileSource,
  {
    provide: ExportOrdersService,
    // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
    useFactory: (
      reads: Reads,
      files: Files,
      jobs: Jobs,
      units: Units,
      queue: OrderExportQueue,
      activity: Activity,
      ids: SnowflakeIdGeneratorPort,
      meter: OrderOpsMeter,
    ) => new ExportOrdersService({ reads, files, jobs, units, queue, activity, ids, meter }),
    inject: [
      OrderExportReadsAdapter,
      OrderExportFilesAdapter,
      OrderExportJobStore,
      OrderExportUnitOfWorkAdapter,
      OrderExportQueue,
      SettingsActivityAdapter,
      SNOWFLAKE_ID_GENERATOR,
      ORDER_OPS_METER,
    ],
  },
  {
    provide: RunOrderExportService,
    // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
    useFactory: (reads: Reads, files: Files, jobs: Jobs, units: Units, activity: Activity, meter: OrderOpsMeter) =>
      new RunOrderExportService({ reads, files, jobs, units, activity, meter }),
    inject: [
      OrderExportReadsAdapter,
      OrderExportFilesAdapter,
      OrderExportJobStore,
      OrderExportUnitOfWorkAdapter,
      SettingsActivityAdapter,
      ORDER_OPS_METER,
    ],
  },
  {
    provide: OrderExportStatusService,
    useFactory: (jobs: Jobs, files: Files) => new OrderExportStatusService({ jobs, files }),
    inject: [OrderExportJobStore, OrderExportFilesAdapter],
  },
  OrderExportRegistration,
];
