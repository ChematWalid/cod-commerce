import { CodOrderAssignmentReader } from '@cod/plugin-order-intake';
import type { Provider } from '@nestjs/common';
import { SETTINGS_WRITE_GATE } from '../application/gates';
import { RulesService } from '../application/rules.service';
import { SettingsService } from '../application/settings.service';
import { SummaryService } from '../application/summary.service';
import { AssignmentRuleRepository } from './assignment-rule.repository';
import { AssignmentSettingsRepository } from './assignment-settings.repository';
import { OrderOpsSettingsWriteGate } from './order-ops-gates.adapter';
import { PgDistributionLock } from './pg-distribution-lock';
import { DistributionActivityAdapter } from './settings-activity.adapter';
import { TeamAssignableMembers } from './team-assignable-members.adapter';

/** The settings, rules and summary use cases (D4417) over their adapters, and the settings gate. */
export const DISTRIBUTION_API_PROVIDERS: Provider[] = [
  DistributionActivityAdapter,
  { provide: SETTINGS_WRITE_GATE, useClass: OrderOpsSettingsWriteGate },
  {
    provide: SettingsService,
    useFactory: (settings: AssignmentSettingsRepository, activity: DistributionActivityAdapter) =>
      new SettingsService({ settings, activity }),
    inject: [AssignmentSettingsRepository, DistributionActivityAdapter],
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
