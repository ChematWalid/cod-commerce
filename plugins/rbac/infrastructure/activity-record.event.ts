import type { TenantScope } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { VendureEvent } from '@vendure/core';
import type { ActivityEntryInput } from '../domain/activity';

/**
 * Publish this to record an activity row in the publisher's own transaction (D66): the row commits or rolls back
 * with the caller's work. A failure to record rejects `EventBus.publish`.
 *
 * `scope` is the business; left out, it is the one `@requirePermission` resolved for `ctx`. Work that may run where no
 * tenant guard ran (a public handler, a task, a consumer) names it (D208).
 */
export class ActivityRecordEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly entry: Omit<ActivityEntryInput, 'scope'>,
    readonly scope?: TenantScope,
  ) {
    super();
  }
}
