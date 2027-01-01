import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, type StockProductView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { ItemName, StoreName } from './atoms';

const WORDS = {
  open: { label: 'inventory.hide-sizes', name: 'inventory.hide-sizes-of' },
  closed: { label: 'inventory.show-sizes', name: 'inventory.show-sizes-of' },
} as const;

interface SizeToggleProps {
  readonly product: StockProductView;
  readonly storeName: string | null;
  readonly isOpen: boolean;
  readonly onToggle: () => void;
}

export function SizeToggle({ product, storeName, isOpen, onToggle }: SizeToggleProps): ReactNode {
  const { i18n } = useLingui();
  const words = WORDS[isOpen ? 'open' : 'closed'];
  const count = product.variants.length;
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <ItemName>{product.title}</ItemName>
      </span>
      <StoreName name={storeName} />
      <TapButton
        variant="ghost"
        className="-ms-3"
        aria-expanded={isOpen}
        aria-label={i18n._(words.name, { count, name: isolateName(product.title) })}
        onClick={onToggle}
      >
        {i18n._(words.label, { count })}
      </TapButton>
    </div>
  );
}
