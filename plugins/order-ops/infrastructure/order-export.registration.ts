import {
  IMPORTS_EXPORTS_JOB_REGISTRAR,
  type ImportsExportsJobData,
  type ImportsExportsJobRegistrar,
  type ImportsExportsJobRowSource,
  type ImportStoreScope,
} from '@cod/plugin-catalog-import';
import { IMPORTS_EXPORTS_JOB_KINDS } from '@cod/shared';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import type { ExportContext } from '../application/export-context';
import { RunOrderExportService } from '../application/run-order-export.service';
import { OrderExportJobScan } from './order-export-job.scan';
import { OrderExportJobStore } from './order-export-job.store';

/**
 * Registers the `order-export` kind on catalog-import's `imports-exports` registrar (D4207, D2252) with its rows'
 * source. The worker opens each job from its row (scope, actor) before the handler runs, in the store's channel
 * context; the handler reads that store whole as the row's actor.
 */
@Injectable()
export class OrderExportRegistration implements OnModuleInit {
  constructor(
    @Inject(IMPORTS_EXPORTS_JOB_REGISTRAR) private readonly registrar: ImportsExportsJobRegistrar,
    private readonly runner: RunOrderExportService<ExportContext<RequestContext>>,
    private readonly scan: OrderExportJobScan,
    private readonly jobs: OrderExportJobStore,
  ) {}

  onModuleInit(): void {
    const rows: ImportsExportsJobRowSource = {
      rowScopeOf: (id) => this.scan.rowScopeOf(id),
      markFailed: async (scope, id, failure) => {
        await this.jobs.markFailed(scope, id, failure);
      },
    };
    this.registrar.register(
      IMPORTS_EXPORTS_JOB_KINDS.orderExport,
      (data, ctx, scope) => this.run(data, ctx, scope),
      rows,
    );
  }

  private async run(data: ImportsExportsJobData, request: RequestContext, scope: ImportStoreScope): Promise<void> {
    const row = await this.scan.rowScopeOf(data.recordId);
    const job = { storeId: scope.storeId, administratorId: row?.actorAdministratorId ?? null };
    await this.runner.run({ request, businessId: scope.businessId, job }, data.recordId);
  }
}
