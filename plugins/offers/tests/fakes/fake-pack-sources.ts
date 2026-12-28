import type { LiveVariantsPort } from '../../domain/ports/live-variants.port';
import type { OperationContext } from '../../domain/ports/operation-context.port';
import type { PackOptionsPort, PackPosition } from '../../domain/ports/pack-options.port';
import type { StoreScope } from '../../domain/store-scope';

/** The packs of a store in memory, recording the variant ids of every read. */
export class FakePackOptions implements PackOptionsPort {
  readonly packs = new Map<string, readonly PackPosition[]>();
  readonly asked: (readonly string[])[] = [];

  of(_ctx: OperationContext, _scope: StoreScope, variantIds: readonly string[]) {
    this.asked.push(variantIds);
    return Promise.resolve(new Map([...this.packs].filter(([variantId]) => variantIds.includes(variantId))));
  }
}

/** Every variant is live but those a test retires, recording the variant ids of every read. */
export class FakeLiveVariants implements LiveVariantsPort {
  readonly retired = new Set<string>();
  readonly asked: (readonly string[])[] = [];

  liveIdsAmong(_ctx: OperationContext, variantIds: readonly string[]) {
    this.asked.push(variantIds);
    return Promise.resolve(new Set(variantIds.filter((variantId) => !this.retired.has(variantId))));
  }
}
