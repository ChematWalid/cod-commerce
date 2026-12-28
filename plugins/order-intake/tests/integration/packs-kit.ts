import type { PublicOrderDraftInput } from '@cod/shared';
import { makePack, type StoreFixture } from '@cod/testing';
import type { IntakeSuite } from './order-intake-http-kit';
import { aVariant, sqlOf } from './order-mechanics-kit';

/** A pack of store A's own product sold in red or blue, and a variant it does not hold. */
export interface PackOfShirts {
  readonly pack: string;
  readonly red: string;
  readonly blue: string;
  readonly other: string;
}

/** Makes a {@link PackOfShirts} in `store`; `name` keeps its products apart from the file's others. */
export async function aPackOfShirts(
  { app, fixtures }: IntakeSuite,
  store: StoreFixture,
  name: string,
): Promise<PackOfShirts> {
  const made = {
    pack: await aVariant(app, store, `${name} pack`, 2_400),
    red: await aVariant(app, store, `${name} red`, 2_000),
    blue: await aVariant(app, store, `${name} blue`, 2_000),
    other: await aVariant(app, store, `${name} other`, 2_000),
  };
  const where = { business: fixtures.a, store, packVariantId: made.pack };
  await makePack(sqlOf(app), where, [{ variantIds: [made.red, made.blue], quantity: 1 }]);
  return made;
}

/** The draft lines of `pack`, one per picked variant. */
export const packLines = (pack: string, ...picked: readonly string[]): PublicOrderDraftInput['orderItems'] =>
  picked.map((variantId) => ({ variantId: pack, quantity: 1, contents: [{ variantId, quantity: 1 }] }));
