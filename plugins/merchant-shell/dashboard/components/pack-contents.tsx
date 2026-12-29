import { isolateLtr, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useId } from 'react';

interface PackedGoods {
  readonly variantId: string;
  readonly label: string | null;
  readonly quantity: number;
}

interface PackContentsProps<Goods extends PackedGoods> {
  readonly contents: readonly Goods[];
  readonly packs: number;
  readonly factsOf?: (goods: Goods) => ReactNode;
}

/** What ONE pack of a line holds; says so when the line has several packs. */
export function PackContents<Goods extends PackedGoods>(props: PackContentsProps<Goods>): ReactNode {
  const { contents, packs, factsOf } = props;
  const { i18n } = useLingui();
  const titleId = useId();
  if (contents.length === 0) return null;
  return (
    <div className="mt-1 grid gap-1 text-xs font-normal">
      <p id={titleId} className="text-muted-foreground">
        {i18n._(packs > 1 ? 'shell.pack-contents-each' : 'shell.pack-contents')}
      </p>
      <ul aria-labelledby={titleId} className="border-border grid gap-1 border-s-2 ps-3">
        {contents.map((goods) => (
          <li key={goods.variantId} className="[overflow-wrap:anywhere]">
            {i18n._('shell.pack-units', {
              units: isolateLtr(goods.quantity),
              product: isolateName(goods.label ?? i18n._('shell.pack-product-removed')),
            })}
            {factsOf?.(goods)}
          </li>
        ))}
      </ul>
    </div>
  );
}
