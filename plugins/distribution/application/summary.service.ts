import { type AssignmentSummary, DISTRIBUTION_DEFAULTS, type TenantScope } from '@cod/shared';
import { assigneeStateOf } from '../domain/eligibility';
import type { AssignableMembers } from '../domain/ports/assignable-members.port';
import type { OpenOrderCounts } from '../domain/ports/open-order-counts.port';
import type { SettingsStore } from '../domain/ports/settings-store.port';

/** What the summary reads through. */
export interface SummaryPorts {
  readonly settings: SettingsStore;
  readonly members: AssignableMembers;
  readonly counts: OpenOrderCounts;
}

/** The distribution page's head and every picker's member list (D4408, M8): each member's load and state. */
export class SummaryService {
  constructor(private readonly ports: SummaryPorts) {}

  /**
   * The mode, the open orders nobody holds or reclaim flagged, and every member with an administrator, paused and
   * inactive ones included (manual assign accepts paused members).
   *
   * @throws {AssignmentSettingsInvalidError} when the stored settings no longer parse.
   */
  async summary(scope: TenantScope): Promise<AssignmentSummary> {
    const stored = await this.ports.settings.find(scope);
    const members = await this.ports.members.list(scope);
    const ids = members.map(({ administratorId }) => administratorId);
    const counts = await this.ports.counts.openCountsByAssignee(scope, ids);
    return {
      mode: (stored?.settings ?? DISTRIBUTION_DEFAULTS).mode,
      unassignedOpen: await this.ports.counts.unassignedOpenCount(scope),
      flagged: await this.ports.counts.flaggedOpenCount(scope),
      members: members.map((member) => {
        const openOrders = counts.get(member.administratorId) ?? 0;
        const { administratorId, memberId, name, maxOpenOrders } = member;
        return {
          administratorId,
          memberId,
          name,
          openOrders,
          maxOpenOrders,
          state: assigneeStateOf(member, openOrders),
        };
      }),
    };
  }
}
