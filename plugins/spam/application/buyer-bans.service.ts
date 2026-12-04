import type { SpamBlockReason, TenantScope } from '@cod/shared';
import { SpamEntryExistsError } from '../domain/errors';
import type { BlockTarget, SpamBlockRow } from '../domain/spam-block';
import type { SpamBanEventsPort, SpamBlockStore, SpamTransactionPort } from './ports/spam-blocks.port';

/** What the bans read and write through. */
export interface BuyerBansPorts {
  readonly blocks: SpamBlockStore;
  readonly transactions: SpamTransactionPort;
  readonly events: SpamBanEventsPort;
}

/** A ban's outcome: the block row, and whether this call made it (false: it was there already). */
export interface BanOutcome {
  readonly block: SpamBlockRow;
  readonly created: boolean;
}

/**
 * Bans and unbans a phone or device business-wide (D4506): the block refuses the buyer in every store of the
 * business. Each change and its `customer.banned` / `customer.unbanned` event commit together, exactly once: a repeat
 * that changes nothing (already blocked, already gone, a concurrent writer first) writes no event.
 */
export class BuyerBans {
  constructor(private readonly ports: BuyerBansPorts) {}

  /** Blocks `target` for `reason`; a target already blocked keeps its row and reason. */
  async ban(scope: TenantScope, target: BlockTarget, reason: SpamBlockReason): Promise<BanOutcome> {
    try {
      return await this.ports.transactions.run(scope, async (tx) => {
        const existing = await this.ports.blocks.find(tx, target);
        if (existing !== null) return { block: existing, created: false };
        const block = await this.ports.blocks.insert(tx, { ...target, reason });
        await this.ports.events.banned(tx, block);
        return { block, created: true };
      });
    } catch (error: unknown) {
      if (!(error instanceof SpamEntryExistsError)) throw error;
      const winner = await this.ports.blocks.find(scope, target);
      if (winner === null) throw error;
      return { block: winner, created: false };
    }
  }

  /** Lifts the block on `target`; the removed row, or null when it was not blocked. */
  async unban(scope: TenantScope, target: BlockTarget): Promise<SpamBlockRow | null> {
    return this.ports.transactions.run(scope, async (tx) => this.remove(tx, await this.ports.blocks.find(tx, target)));
  }

  /** Lifts the block row `id` of the scope's business; the removed row, or null when there is none. */
  async unbanById(scope: TenantScope, id: string): Promise<SpamBlockRow | null> {
    return this.ports.transactions.run(scope, async (tx) => this.remove(tx, await this.ports.blocks.findById(tx, id)));
  }

  private async remove(tx: TenantScope, block: SpamBlockRow | null): Promise<SpamBlockRow | null> {
    if (block === null || !(await this.ports.blocks.delete(tx, block.id))) return null;
    await this.ports.events.unbanned(tx, block);
    return block;
  }
}
