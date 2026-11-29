import type { OperationContext } from '../../domain/ports/operation-context';
import type { ProjectionLockPort, ProjectionLockWait } from '../../domain/ports/projection-lock.port';
import type { StoreScope } from '../../domain/store-scope';

/** One lock taken, and how many catalog reads had happened when it was granted. */
export interface TakenLock {
  readonly key: string;
  readonly readsBefore: number;
  readonly wait: ProjectionLockWait;
}

interface HeldLock {
  readonly ctx: OperationContext;
  readonly released: Promise<void>;
  readonly release: () => void;
}

/**
 * {@link ProjectionLockPort} in memory: a lock is held by its context until {@link release} (the commit), and is
 * re-entrant for that context. Every key is exclusive and store and product keys are independent: enough to test the
 * order of locks and reads, not Postgres's shared mode.
 */
export class FakeProjectionLocks implements ProjectionLockPort {
  readonly taken: TakenLock[] = [];
  private readonly held = new Map<string, HeldLock>();

  constructor(private readonly reads: readonly string[]) {}

  lockProduct(ctx: OperationContext, scope: StoreScope, productId: string): Promise<void> {
    return this.take(ctx, `product:${scope.storeId}/${productId}`, 'bounded');
  }

  lockStore(ctx: OperationContext, scope: StoreScope, wait: ProjectionLockWait): Promise<void> {
    return this.take(ctx, `store:${scope.storeId}`, wait);
  }

  /** Ends the transaction of `ctx`: frees every lock it holds. */
  release(ctx: OperationContext): void {
    for (const [key, lock] of this.held) {
      if (lock.ctx !== ctx) continue;
      this.held.delete(key);
      lock.release();
    }
  }

  private async take(ctx: OperationContext, key: string, wait: ProjectionLockWait): Promise<void> {
    for (let lock = this.held.get(key); lock !== undefined && lock.ctx !== ctx; lock = this.held.get(key)) {
      await lock.released;
    }
    if (!this.held.has(key)) {
      let release = (): void => undefined;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      this.held.set(key, { ctx, released, release });
    }
    this.taken.push({ key, readsBefore: this.reads.length, wait });
  }
}
