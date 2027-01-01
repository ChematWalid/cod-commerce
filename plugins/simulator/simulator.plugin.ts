import { FinancePlugin, FinanceSettingsRepository } from '@cod/plugin-finance';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { StudiesController } from './api/studies.controller';
import { StudyScopes } from './api/study-scopes';
import { STUDIES_LOCK, STUDY_STORE, type StudiesLock, type StudyStore } from './application/ports/studies.port';
import { STUDY_ACTIVITY_LOG, type StudyActivityLog } from './application/ports/study-activity.port';
import { StudiesService } from './application/studies.service';
import { PgStudiesLock } from './infrastructure/pg-studies-lock';
import { SimulationEntity } from './infrastructure/simulation.entity';
import { OtelSimulatorSignals } from './infrastructure/simulator.signals';
import { StudyActivityAdapter } from './infrastructure/study-activity.adapter';
import defaultFees from './infrastructure/study-defaults.json';
import { TypeOrmStudyStore } from './infrastructure/typeorm-study.store';

/** A business's saved product studies and their results, over REST. */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, RateLimitPlugin, FinancePlugin],
  entities: [SimulationEntity],
  providers: [
    StudyScopes,
    { provide: STUDY_STORE, useClass: TypeOrmStudyStore },
    { provide: STUDIES_LOCK, useClass: PgStudiesLock },
    { provide: STUDY_ACTIVITY_LOG, useClass: StudyActivityAdapter },
    {
      provide: StudiesService,
      useFactory: (
        ...[studies, lock, activity, fees]: [StudyStore, StudiesLock, StudyActivityLog, FinanceSettingsRepository]
      ) => new StudiesService({ studies, lock, activity, fees, signals: new OtelSimulatorSignals(), defaultFees }),
      inject: [STUDY_STORE, STUDIES_LOCK, STUDY_ACTIVITY_LOG, FinanceSettingsRepository],
    },
  ],
  controllers: [StudiesController],
  dashboard: './dashboard/index.tsx',
  compatibility: '^3.8.0',
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a Vendure plugin is a decorated class
export class SimulatorPlugin {}
