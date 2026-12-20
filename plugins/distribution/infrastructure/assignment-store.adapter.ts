import type { AssignmentRuleView, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { AssignmentStore, StoredAssignmentSettings } from '../domain/ports/assignment-store.port';
import { AssignmentRuleRepository } from './assignment-rule.repository';
import { AssignmentSettingsRepository } from './assignment-settings.repository';
import { PgDistributionLock } from './pg-distribution-lock';

/** {@link AssignmentStore} over distribution's lock and its two tables. */
@Injectable()
export class DistributionAssignmentStore implements AssignmentStore {
  constructor(
    private readonly lock: PgDistributionLock,
    private readonly settings: AssignmentSettingsRepository,
    private readonly rules: AssignmentRuleRepository,
  ) {}

  lockBusiness(scope: TenantScope): Promise<void> {
    return this.lock.lockBusiness(scope);
  }

  settingsOf(scope: TenantScope): Promise<StoredAssignmentSettings | null> {
    return this.settings.find(scope);
  }

  savePointer(scope: TenantScope, administratorId: string | null): Promise<void> {
    return this.settings.savePointer(scope, administratorId);
  }

  rulesOf(scope: TenantScope): Promise<readonly AssignmentRuleView[]> {
    return this.rules.list(scope);
  }
}
