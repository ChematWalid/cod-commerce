import type { StockVariantView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { PLACE_TEST_ID } from '../constants';
import { ItemName, Units } from './atoms';

export function Places({ item }: { readonly item: StockVariantView }): ReactNode {
  const { i18n } = useLingui();
  if (item.places === undefined) return null;
  return (
    <ul aria-label={i18n._('inventory.per-location')} className="text-muted-foreground grid gap-1 text-xs">
      {item.places.map(({ locationId, name, quantity }) => (
        <li key={locationId} data-testid={PLACE_TEST_ID}>
          <ItemName>{name}</ItemName>: <Units count={quantity} />
        </li>
      ))}
    </ul>
  );
}
