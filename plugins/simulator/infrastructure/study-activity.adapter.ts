import { ClientIpResolver } from '@cod/plugin-rate-limit';
import { ActivityRecordEvent, requestOrigin } from '@cod/plugin-rbac/member-access';
import { requestContextOf } from '@cod/plugin-tenancy';
import { ACTIVITY_ACTIONS, ACTIVITY_ENTITY_TYPES, type ActivityAction, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, EventBus, type RequestContext } from '@vendure/core';
import type { StudyActivityLog, StudyChange } from '../application/ports/study-activity.port';

const ENTRY_OF: Readonly<Record<StudyChange, { readonly action: ActivityAction; readonly summary: string }>> = {
  create: { action: ACTIVITY_ACTIONS.PRODUCT_STUDY_CREATED, summary: 'Product study created' },
  update: { action: ACTIVITY_ACTIONS.PRODUCT_STUDY_UPDATED, summary: 'Product study updated' },
  duplicate: { action: ACTIVITY_ACTIONS.PRODUCT_STUDY_DUPLICATED, summary: 'Product study copied' },
  delete: { action: ACTIVITY_ACTIONS.PRODUCT_STUDY_DELETED, summary: 'Product study deleted' },
};

@Injectable()
export class StudyActivityAdapter implements StudyActivityLog {
  constructor(
    private readonly events: EventBus,
    private readonly administrators: AdministratorService,
    private readonly ips: ClientIpResolver,
  ) {}

  async record(tx: TenantScope, change: StudyChange, studyId: string): Promise<void> {
    const ctx = requestContextOf(tx);
    if (ctx === undefined) throw new Error('A study activity entry needs the request that made the change');
    await this.events.publish(
      new ActivityRecordEvent(ctx, {
        ...ENTRY_OF[change],
        entityType: ACTIVITY_ENTITY_TYPES.PRODUCT_STUDY,
        entityId: studyId,
        diff: {},
        actorAdministratorId: await this.administratorIdOf(ctx),
        ...requestOrigin(ctx, this.ips),
      }),
    );
  }

  private async administratorIdOf(ctx: RequestContext): Promise<number | null> {
    if (ctx.activeUserId === undefined) return null;
    const administrator = await this.administrators.findOneByUserId(ctx, ctx.activeUserId, []);
    return administrator === undefined ? null : (administrator.id as number);
  }
}
