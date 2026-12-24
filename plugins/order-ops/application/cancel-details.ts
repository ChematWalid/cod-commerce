import type { BlockCancelPolicy, CancelOrderRequest, TenantScope } from '@cod/shared';
import { type CancelMode, cancelReasonOf } from '../domain/cancel-policy';
import { NO_REASON_GIVEN } from '../domain/constants';
import type { CancelReasonStore } from '../domain/ports/cancel-reason-store.port';
import type { MoveDetails } from '../domain/ports/order-actions.port';
import type { OrderSettingsStore } from '../domain/ports/order-settings-store.port';
import { cancelReasonGroupOf } from '../domain/signals/classify';

/** What a cancel's details read: the business's settings and its cancel reasons. */
export interface CancelDetailsPorts {
  readonly settings: Pick<OrderSettingsStore, 'get'>;
  readonly reasons: Pick<CancelReasonStore, 'list'>;
}

/**
 * The cancel to record, with the reason the policy allows (`cancelReasonOf`): reason ids are looked up among the
 * business's own, so a foreign id is unknown. `mode` says who cancels.
 */
export async function cancelDetailsOf(
  ports: CancelDetailsPorts,
  scope: TenantScope,
  request: CancelOrderRequest,
  mode: CancelMode,
): Promise<NonNullable<MoveDetails['cancel']>> {
  const [settings, reasons] = await Promise.all([ports.settings.get(scope), ports.reasons.list(scope)]);
  const facts = {
    requireReason: settings.requireCancelReason,
    reasonsConfigured: reasons.some((row) => !row.archived),
    reasonId: request.cancelReasonId,
    reason: reasons.find((row) => row.id === request.cancelReasonId) ?? null,
    note: request.note,
  };
  const outcome = cancelReasonOf(facts);
  const note = [request.note, mode.mark].filter((part) => part !== undefined).join('\n');
  return {
    reasonId: outcome === NO_REASON_GIVEN ? null : outcome.reasonId,
    note: note === '' ? null : note,
    source: mode.source,
    reasonGroup: cancelReasonGroupOf(facts.reason?.name ?? null),
  };
}

/** The live reasons a block's dialog offers, and whether one must be chosen (issue 619). */
export async function blockCancelPolicyOf(ports: CancelDetailsPorts, scope: TenantScope): Promise<BlockCancelPolicy> {
  const settings = await ports.settings.get(scope);
  const live = (await ports.reasons.list(scope)).filter((row) => !row.archived);
  return {
    reasonRequired: settings.requireCancelReason && live.length > 0,
    cancelReasons: live.map(({ id, name, askForNote }) => ({ id, name, askForNote })),
  };
}
