import { CodOrderAssignmentReader } from '@cod/plugin-order-intake';
import { SettingsGate } from '@cod/plugin-order-ops';
import type { Provider } from '@nestjs/common';
import { SETTINGS_WRITE_GATE } from '../application/gates';
import { SUMMARY_REACH } from '../application/order-reach';
import { RulesService } from '../application/rules.service';
import { SettingsService } from '../application/settings.service';
import { SummaryService } from '../application/summary.service';
import { AssignmentRuleRepository } from './assignment-rule.repository';
import { AssignmentSettingsRepository } from './assignment-settings.repository';
import { OrderOpsSummaryReach } from './order-ops-reach.adapter';
import { PgDistributionLock } from './pg-distribution-lock';
import { DistributionActivityAdapter } from './settings-activity.adapter';
import { TeamAssignableMembers } from './team-assignable-members.adapter';

/**
 * The settings, rules and summary use cases (D4417) over their adapters; the settings gate is order-ops' own (it
 * already has the port's shape, B1) and the summary reads within order-ops' holdings (D4424).
 */
export const DISTRIBUTION_API_PROVIDERS: Provider[] = [
  DistributionActivityAdapter,
  { provide: SETTINGS_WRITE_GATE, useExisting: SettingsGate },
  { provide: SUMMARY_REACH, useClass: OrderOpsSummaryReach },
  {
    provide: SettingsService,
    useFactory: (
      settings: AssignmentSettingsRepository,
      lock: PgDistributionLock,
      activity: DistributionActivityAdapter,
    ) => new SettingsService({ settings, lock, activity }),
    inject: [AssignmentSettingsRepository, PgDistributionLock, DistributionActivityAdapter],
  },
  {
    provide: RulesService,
    useFactory: (
      rules: AssignmentRuleRepository,
      lock: PgDistributionLock,
      members: TeamAssignableMembers,
      activity: DistributionActivityAdapter,
    ) => new RulesService({ rules, lock, members, activity }),
    inject: [AssignmentRuleRepository, PgDistributionLock, TeamAssignableMembers, DistributionActivityAdapter],
  },
  {
    provide: SummaryService,
    useFactory: (
      settings: AssignmentSettingsRepository,
      members: TeamAssignableMembers,
      counts: CodOrderAssignmentReader,
    ) => new SummaryService({ settings, members, counts }),
    inject: [AssignmentSettingsRepository, TeamAssignableMembers, CodOrderAssignmentReader],
  },
];
