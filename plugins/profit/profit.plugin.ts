import { FinancePlugin, FixedCosts, OwedRefunds, StoresAdapter } from '@cod/plugin-finance';
import { RestI18nMiddleware } from '@cod/plugin-finance/desk';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { ProfitController } from './api/profit.controller';
import { ProfitReportService } from './application/profit-report.service';
import type { ReportPorts } from './application/report-ports';
import { ProfitRepository } from './infrastructure/profit.repository';
import { OtelProfitSignals } from './infrastructure/profit.signals';

type Ports = [
  ReportPorts['reads'],
  ReportPorts['refunds'],
  ReportPorts['fixedCosts'],
  ReportPorts['stores'],
  ReportPorts['signals'],
];

/** What a business earned in a range of days, over REST. */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, FinancePlugin],
  providers: [
    ProfitRepository,
    OtelProfitSignals,
    {
      provide: ProfitReportService,
      useFactory: (...[reads, refunds, fixedCosts, stores, signals]: Ports) =>
        new ProfitReportService({ reads, refunds, fixedCosts, stores, signals }),
      inject: [ProfitRepository, OwedRefunds, FixedCosts, StoresAdapter, OtelProfitSignals],
    },
  ],
  controllers: [ProfitController],
  compatibility: '^3.8.0',
})
export class ProfitPlugin implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(ProfitController);
  }
}
