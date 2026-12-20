import { type AssignmentSummary, DISTRIBUTION_DEFAULTS, type TenantScope } from '@cod/shared';
import { assigneeStateOf, seesAnyStore } from '../domain/eligibility';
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
   * The mode, the open orders on `storeIds` nobody holds or reclaim flagged, and the members with an administrator who
   * see one of `storeIds` (D4424), paused and inactive ones included (manual assign accepts paused members).
   * shortcut: a member's state comes from their load on `storeIds` only, so one full on other stores shows eligible;
   * count business-wide for the state if store-limited managers need it.
   *
   * @throws {AssignmentSettingsInvalidError} when the stored settings no longer parse.
   */
  async summary(scope: TenantScope, storeIds: readonly string[]): Promise<AssignmentSummary> {
    const stored = await this.ports.settings.find(scope);
    const members = (await this.ports.members.list(scope)).filter((member) => seesAnyStore(member, storeIds));
    const ids = members.map(({ administratorId }) => administratorId);
    const counts = await this.ports.counts.openCountsByAssignee(scope, ids, storeIds);
    return {
      mode: (stored?.settings ?? DISTRIBUTION_DEFAULTS).mode,
      unassignedOpen: await this.ports.counts.unassignedOpenCount(scope, storeIds),
      flagged: await this.ports.counts.flaggedOpenCount(scope, storeIds),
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
