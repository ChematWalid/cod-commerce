import { RowList, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { UNPRICED_TEST_ID } from '../constants';
import { gapWordsOf, nextGapIdOf, type UnpricedItem } from '../model/buy-prices';
import { ItemName, Money, Said, Sku, StoreName } from './atoms';

interface OfItem {
  readonly item: UnpricedItem;
}

export function Gap({ item }: OfItem): ReactNode {
  return (
    <ul className="grid gap-1">
      {gapWordsOf(item).map((words) => (
        <li key={words.id}>
          <Said words={words} />
        </li>
      ))}
    </ul>
  );
}

function UnpricedName({ item, openStoreId }: OfItem & { readonly openStoreId: string | undefined }): ReactNode {
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <ItemName>{item.name}</ItemName>
      </span>
      {'sku' in item && <Sku sku={item.sku} />}
      <StoreName name={item.storeId === openStoreId ? null : item.storeName} />
    </div>
  );
}

function PriceNow({ item }: OfItem): ReactNode {
  const { i18n } = useLingui();
  const nextGapId = nextGapIdOf(item);
  if (item.price !== null) return <Money amount={item.price} />;
  return (
    <div className="grid gap-1">
      <span>{i18n._('inventory.no-price')}</span>
      {nextGapId !== undefined && (
        <span className="text-muted-foreground max-w-prose text-xs">{i18n._(nextGapId)}</span>
      )}
    </div>
  );
}

interface BuyPricesListProps {
  readonly labelId: string;
  readonly rows: readonly UnpricedItem[];
  readonly openStoreId: string | undefined;
  readonly isBusy: boolean;
  readonly onFill: (item: UnpricedItem) => void;
}

export function BuyPricesList({ labelId, rows, openStoreId, isBusy, onFill }: BuyPricesListProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <RowList
      labelId={labelId}
      testId={UNPRICED_TEST_ID}
      rows={rows}
      columns={[
        { labelId, cell: (item) => <UnpricedName item={item} openStoreId={openStoreId} /> },
        { labelId: 'inventory.col-without-price', cell: (item) => <Gap item={item} /> },
        { labelId: 'inventory.col-price-now', cell: (item) => <PriceNow item={item} /> },
      ]}
      actions={(item) =>
        item.mayFill && (
          <TapButton
            variant="outline"
            disabled={isBusy}
            aria-label={i18n._('inventory.fill-of', { name: isolateName(item.name) })}
            onClick={() => {
              onFill(item);
            }}
          >
            {i18n._('inventory.fill')}
          </TapButton>
        )
      }
    />
  );
}
