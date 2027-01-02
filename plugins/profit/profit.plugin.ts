import { CatalogPlugin, ProductNamesReader } from '@cod/plugin-catalog';
import { ExpenseNames, FinancePlugin, FixedCosts, OwedRefunds, StoresAdapter } from '@cod/plugin-finance';
import { RestI18nMiddleware } from '@cod/plugin-finance/desk';
import { CodOrderRefundsReader, OrderIntakePlugin } from '@cod/plugin-order-intake';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { ProductsController } from './api/products.controller';
import { ProfitController } from './api/profit.controller';
import { AdProfitsService } from './application/ad-profits.service';
import { ProductProfitsService } from './application/product-profits.service';
import { ProfitChangesService } from './application/profit-changes.service';
import { ProfitReportService } from './application/profit-report.service';
import type { ChangePorts, ReportPorts } from './application/report-ports';
import type { ViewPorts } from './application/view-ports';
import { WilayaProfitsService } from './application/wilaya-profits.service';
import { ProfitRepository } from './infrastructure/profit.repository';
import { OtelProfitSignals } from './infrastructure/profit.signals';
import { ProfitRuns } from './infrastructure/profit-runs';

type Ports = [
  ReportPorts['reads'] & ReportPorts['changes'],
  ReportPorts['refunds'],
  ReportPorts['fixedCosts'],
  ReportPorts['stores'],
  ReportPorts['runs'],
];
type PortsOfChanges = [
  ChangePorts['changes'],
  ChangePorts['orders'],
  ChangePorts['expenses'],
  ChangePorts['stores'],
  ChangePorts['runs'],
];
type PortsOfViews = [ViewPorts['views'], ViewPorts['names'], ViewPorts['stores'], ViewPorts['runs']];

const VIEW_PORTS = [ProfitRepository, ProductNamesReader, StoresAdapter, ProfitRuns];
const VIEWS = [ProductProfitsService, WilayaProfitsService, AdProfitsService] as const;

/** What a business earned in a range of days, over REST. */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, RateLimitPlugin, CatalogPlugin, OrderIntakePlugin, FinancePlugin],
  providers: [
    ProfitRepository,
    OtelProfitSignals,
    ProfitRuns,
    {
      provide: ProfitReportService,
      useFactory: (...[reads, refunds, fixedCosts, stores, runs]: Ports) =>
        new ProfitReportService({ reads, changes: reads, refunds, fixedCosts, stores, runs }),
      inject: [ProfitRepository, OwedRefunds, FixedCosts, StoresAdapter, ProfitRuns],
    },
    {
      provide: ProfitChangesService,
      useFactory: (...[changes, orders, expenses, stores, runs]: PortsOfChanges) =>
        new ProfitChangesService({ changes, orders, expenses, stores, runs }),
      inject: [ProfitRepository, CodOrderRefundsReader, ExpenseNames, StoresAdapter, ProfitRuns],
    },
    ...VIEWS.map((View) => ({
      provide: View,
      useFactory: (...[views, names, stores, runs]: PortsOfViews) => new View({ views, names, stores, runs }),
      inject: VIEW_PORTS,
    })),
  ],
  controllers: [ProfitController, ProductsController],
  dashboard: './dashboard/index.tsx',
  compatibility: '^3.8.0',
})
export class ProfitPlugin implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(ProfitController, ProductsController);
  }
}
