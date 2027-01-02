import { ExpenseNames, FinancePlugin, FixedCosts, OwedRefunds, StoresAdapter } from '@cod/plugin-finance';
import { RestI18nMiddleware } from '@cod/plugin-finance/desk';
import { CodOrderRefundsReader, OrderIntakePlugin } from '@cod/plugin-order-intake';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { ProfitController } from './api/profit.controller';
import { ProfitChangesService } from './application/profit-changes.service';
import { ProfitReportService } from './application/profit-report.service';
import type { ChangePorts, ReportPorts } from './application/report-ports';
import { ProfitRepository } from './infrastructure/profit.repository';
import { OtelProfitSignals } from './infrastructure/profit.signals';

type Ports = [
  ReportPorts['reads'] & ReportPorts['changes'],
  ReportPorts['refunds'],
  ReportPorts['fixedCosts'],
  ReportPorts['stores'],
  ReportPorts['signals'],
];
type PortsOfChanges = [
  ChangePorts['changes'],
  ChangePorts['orders'],
  ChangePorts['expenses'],
  ChangePorts['stores'],
  ChangePorts['signals'],
];

/** What a business earned in a range of days, over REST. */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, OrderIntakePlugin, FinancePlugin],
  providers: [
    ProfitRepository,
    OtelProfitSignals,
    {
      provide: ProfitReportService,
      useFactory: (...[reads, refunds, fixedCosts, stores, signals]: Ports) =>
        new ProfitReportService({ reads, changes: reads, refunds, fixedCosts, stores, signals }),
      inject: [ProfitRepository, OwedRefunds, FixedCosts, StoresAdapter, OtelProfitSignals],
    },
    {
      provide: ProfitChangesService,
      useFactory: (...[changes, orders, expenses, stores, signals]: PortsOfChanges) =>
        new ProfitChangesService({ changes, orders, expenses, stores, signals }),
      inject: [ProfitRepository, CodOrderRefundsReader, ExpenseNames, StoresAdapter, OtelProfitSignals],
    },
  ],
  controllers: [ProfitController],
  dashboard: './dashboard/index.tsx',
  compatibility: '^3.8.0',
})
export class ProfitPlugin implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(ProfitController);
  }
}
