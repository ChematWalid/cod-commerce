import type { PackComponentLine, PackDefinition } from './pack';
import type { SharedMatrix } from './shared-option';

export interface PackOptions {
  readonly packValue: string | null;
  readonly positions: readonly PackComponentLine[];
}

export interface HeldPackOptions {
  readonly packVariantId: string;
  readonly positions: readonly PackComponentLine[];
}

const positionsOf = (
  { components }: PackDefinition,
  variantIdAt: (line: PackComponentLine, position: number) => string | null,
): readonly PackComponentLine[] =>
  components.map((line, position) => ({
    productId: line.productId,
    variantId: variantIdAt(line, position),
    quantity: line.quantity,
  }));

export function packOptionsOf(definition: PackDefinition, sizes: SharedMatrix | null): readonly PackOptions[] {
  if (sizes === null) return [{ packValue: null, positions: positionsOf(definition, (line) => line.variantId) }];
  return [...sizes.variantsByValue].map(([packValue, variantIds]) => ({
    packValue,
    positions: positionsOf(definition, (_line, position) => variantIds[position] ?? null),
  }));
}
