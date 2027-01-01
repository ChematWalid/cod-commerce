import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, type PackagingView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Badge } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { PACKAGING_ACTION_IDS } from '../constants';
import { useWords } from '../hooks/use-words';
import { separatorOf } from '../model/errors';
import { type PackagingAction, packagingActionsOf, type PackagingRights } from '../model/packaging';
import { ItemName, Money } from './atoms';
import { RowMenu } from './row-menu';

export interface PackagingProps {
  readonly packaging: PackagingView;
}

export interface PackagingActing {
  readonly rights: PackagingRights;
  readonly onOpen: (action: PackagingAction, packaging: PackagingView) => void;
}

export function PackagingName({ packaging }: PackagingProps): ReactNode {
  const { i18n } = useLingui();
  const { language } = useWords();
  const { name, products, isLow, isArchived } = packaging;
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <ItemName>{name}</ItemName>
      </span>
      <span className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
        {products.length === 0
          ? i18n._('inventory.packaging-no-products')
          : products.map((product) => isolateName(product.name)).join(separatorOf(language))}
      </span>
      {isLow && <Badge variant="outline">{i18n._('inventory.flag-low')}</Badge>}
      {isArchived && <span className="text-muted-foreground text-xs">{i18n._('inventory.packaging-is-archived')}</span>}
    </div>
  );
}

export function PackagingPrice({ packaging: { price } }: PackagingProps): ReactNode {
  const { i18n } = useLingui();
  if (price === undefined) return null;
  if (price !== null) return <Money amount={price} />;
  return <span className="text-muted-foreground text-sm">{i18n._('inventory.no-price')}</span>;
}

export function PackagingActions({ packaging, rights, onOpen }: PackagingProps & PackagingActing): ReactNode {
  const { i18n } = useLingui();
  const actions = packagingActionsOf(packaging, rights);
  const inMenu = actions.filter((action) => action !== 'adjust');
  return (
    <div className="flex items-center justify-end gap-1">
      {actions.includes('adjust') && (
        <TapButton
          variant="outline"
          aria-label={i18n._('inventory.adjust-title', { name: isolateName(packaging.name) })}
          onClick={() => {
            onOpen('adjust', packaging);
          }}
        >
          {i18n._(PACKAGING_ACTION_IDS.adjust)}
        </TapButton>
      )}
      <RowMenu
        name={packaging.name}
        actions={inMenu}
        labelIds={PACKAGING_ACTION_IDS}
        onChoose={(action) => {
          onOpen(action, packaging);
        }}
      />
    </div>
  );
}
