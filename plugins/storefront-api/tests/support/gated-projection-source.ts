import type { OperationContext } from '../../domain/ports/operation-context';
import type {
  HoldingPack,
  ProductIdPage,
  ProjectionSource,
  ProjectionSourcePort,
} from '../../domain/ports/projection-source.port';
import type { StoreScope } from '../../domain/store-scope';

/** A held catalog read: `reached` once the read took its value from the catalog, `open` lets it answer. */
export interface ReadGate {
  readonly reached: Promise<void>;
  readonly open: () => void;
}

/** The source's side of a {@link ReadGate}: signal the read happened, then wait to be opened. */
export interface PendingGate {
  readonly reached: () => void;
  readonly opened: Promise<void>;
}

/** A new gate, both sides. */
export function newReadGate(): { pending: PendingGate; gate: ReadGate } {
  let reached = (): void => undefined;
  let open = (): void => undefined;
  const reachedPromise = new Promise<void>((resolve) => {
    reached = resolve;
  });
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { pending: { reached, opened }, gate: { reached: reachedPromise, open } };
}

/**
 * The real catalog source with a pause after a read (#362): the read takes its value from the live catalog, then
 * waits for the test before answering, as a slow delivery or rebuild would between its read and its write.
 */
export class GatedProjectionSource implements ProjectionSourcePort {
  private productGate: PendingGate | undefined;
  private walkGate: PendingGate | undefined;
  private packsGate: PendingGate | undefined;

  constructor(private readonly inner: ProjectionSourcePort) {}

  /** Holds the next product read. */
  holdNextRead(): ReadGate {
    const { pending, gate } = newReadGate();
    this.productGate = pending;
    return gate;
  }

  /** Holds the next page of the store walk that is its last one. */
  holdLastWalkPage(): ReadGate {
    const { pending, gate } = newReadGate();
    this.walkGate = pending;
    return gate;
  }

  holdNextPacksRead(): ReadGate {
    const { pending, gate } = newReadGate();
    this.packsGate = pending;
    return gate;
  }

  isPacked(ctx: OperationContext, scope: StoreScope, productId: string): Promise<boolean> {
    return this.inner.isPacked(ctx, scope, productId);
  }

  async packsHolding(ctx: OperationContext, scope: StoreScope, productId: string): Promise<readonly HoldingPack[]> {
    const packs = await this.inner.packsHolding(ctx, scope, productId);
    const gate = this.packsGate;
    this.packsGate = undefined;
    await passReadGate(gate);
    return packs;
  }

  async productOf(ctx: OperationContext, productId: string): Promise<ProjectionSource | undefined> {
    const source = await this.inner.productOf(ctx, productId);
    const gate = this.productGate;
    this.productGate = undefined;
    await passReadGate(gate);
    return source;
  }

  async productIds(
    ctx: OperationContext,
    scope: StoreScope,
    after: string | null,
    take: number,
  ): Promise<ProductIdPage> {
    const page = await this.inner.productIds(ctx, scope, after, take);
    if (page.next !== null) return page;
    const gate = this.walkGate;
    this.walkGate = undefined;
    await passReadGate(gate);
    return page;
  }
}

/** Lets a read through a gate, if one is set: signals it, then waits until the test opens it. */
export async function passReadGate(gate: PendingGate | undefined): Promise<void> {
  if (gate === undefined) return;
  gate.reached();
  await gate.opened;
}
