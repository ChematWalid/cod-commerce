import { PARCEL_ACTION_ERROR_CODES, type TenantScope } from '@cod/shared';
import { DISPATCH_LEASE_MS, MAX_CARRIER_CALLS } from '../domain/constants';
import {
  type ParcelActionEnd,
  type ParcelActionPatch,
  type ParcelActionRecord,
  savedOutcomeOf,
} from '../domain/parcel-action';
import type { ActionHold, ParcelActionStore } from '../domain/ports/parcel-action.port';
import type { ScopedTransactions } from '../domain/ports/scoped-transactions.port';

/** What {@link ParcelActionHolds} works with. */
export interface ParcelActionHoldPorts {
  readonly transactions: ScopedTransactions;
  readonly actions: Pick<ParcelActionStore, 'lockOpen' | 'updateHeld'>;
  readonly now: () => Date;
}

/** The open actions of a job, held by one run of it. */
export interface HeldActions extends ActionHold {
  readonly lease: Date;
  /** Which run this is, counting from 1, of asking the carrier or of settling its answer. */
  readonly attempts: number;
  readonly actions: readonly ParcelActionRecord[];
}

/** What taking a job's actions came to; null: another run holds them, or they are all over. */
export type ActionClaim =
  | ({ readonly kind: 'claimed' } & HeldActions)
  | { readonly kind: 'exhausted'; readonly actions: readonly ParcelActionRecord[]; readonly end: ParcelActionEnd }
  | null;

/** The lease ran out and another run went on, so this one writes nothing more. */
export class ActionsNotHeldError extends Error {
  override readonly name = 'ActionsNotHeldError';
}

/** How actions end that used all their runs: whether the carrier had answered is what someone must know. */
const exhaustedEnd = (isAnswered: boolean): ParcelActionEnd => ({
  status: 'failed',
  code: isAnswered ? PARCEL_ACTION_ERROR_CODES.SETTLE_FAILED : PARCEL_ACTION_ERROR_CODES.NO_ANSWER,
});

/**
 * The lease of a job's actions (B2). Every write but the claim's names the lease, so a run that lost it changes
 * nothing, and an action ends once.
 */
export class ParcelActionHolds {
  constructor(private readonly ports: ParcelActionHoldPorts) {}

  /** Takes the open actions of `groupId`, or ends the ones whose runs are used up. */
  claim(scope: TenantScope, groupId: string): Promise<ActionClaim> {
    return this.ports.transactions.run(scope, async (tx) => {
      const actions = await this.ports.actions.lockOpen(tx, groupId);
      // Written together, so the first speaks for all.
      const [first] = actions;
      const now = this.ports.now();
      if (first === undefined || (first.claimedUntil !== null && first.claimedUntil > now)) return null;
      const hold = { groupId, lease: first.claimedUntil };
      if (first.attempts >= MAX_CARRIER_CALLS) {
        const end = exhaustedEnd(first.carrierOutcome !== null);
        await this.ports.actions.updateHeld(tx, hold, this.ended(end));
        return { kind: 'exhausted', actions, end };
      }
      const lease = new Date(now.getTime() + DISPATCH_LEASE_MS);
      const attempts = first.attempts + 1;
      await this.ports.actions.updateHeld(tx, hold, { claimedUntil: lease, nextAttemptAt: lease, attempts });
      return { kind: 'claimed', groupId, lease, attempts, actions };
    });
  }

  /**
   * Saves the carrier's answers before any is applied; from here on the carrier is not asked again. This run goes on
   * with the answers whole, a later one with what was saved of them.
   */
  async keepOutcomes(
    scope: TenantScope,
    held: HeldActions,
    answered: readonly ParcelActionRecord[],
  ): Promise<HeldActions> {
    const attempts = 1;
    await this.ports.transactions.run(scope, async (tx) => {
      for (const { id, carrierOutcome } of answered) {
        const saved = carrierOutcome === null ? null : savedOutcomeOf(carrierOutcome);
        await this.write(tx, held, { carrierOutcome: saved, attempts }, id);
      }
    });
    return { ...held, attempts, actions: answered };
  }

  /** Ends one action as `work` says, in one transaction with all that `work` writes. */
  settle(
    scope: TenantScope,
    held: HeldActions,
    actionId: string,
    work: (tx: TenantScope) => Promise<ParcelActionEnd>,
  ): Promise<ParcelActionEnd> {
    return this.ports.transactions.run(scope, async (tx) => {
      const end = await work(tx);
      await this.write(tx, held, this.ended(end), actionId);
      return end;
    });
  }

  /** Ends one action, or all still open. */
  end(scope: TenantScope, held: HeldActions, end: ParcelActionEnd, actionId?: string): Promise<void> {
    return this.write(scope, held, this.ended(end), actionId);
  }

  /** Gives the open actions back until `nextAttemptAt`; false when another run has them. */
  async release(
    scope: TenantScope,
    held: HeldActions,
    { nextAttemptAt, attempts }: { readonly nextAttemptAt: Date; readonly attempts: number },
  ): Promise<boolean> {
    return (await this.ports.actions.updateHeld(scope, held, { claimedUntil: null, nextAttemptAt, attempts })) > 0;
  }

  private async write(scope: TenantScope, hold: ActionHold, patch: ParcelActionPatch, id?: string): Promise<void> {
    if ((await this.ports.actions.updateHeld(scope, hold, patch, id)) === 0) throw new ActionsNotHeldError();
  }

  /** The answer goes with the last run, however it ended: nothing applies it again, and it may hold a courier's words. */
  private ended({ status, code }: ParcelActionEnd): ParcelActionPatch {
    const settledAt = this.ports.now();
    return { status, code: code ?? null, claimedUntil: null, nextAttemptAt: null, settledAt, carrierOutcome: null };
  }
}
