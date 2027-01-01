import { Fact } from '@cod/plugin-merchant-shell/shell-api';
import type { StockVariantView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { PRODUCT_TEST_ID, VARIANT_TEST_ID } from '../constants';
import { isOpen, sumsOf, type UnitSums } from '../model/stock-view';
import { StoreName, Units } from './atoms';
import { Places } from './places';
import { SizeToggle } from './size-toggle';
import type { ProductProps, StockListProps } from './stock-list-props';
import { type RowActions, VariantActions } from './variant-actions';
import { BuyPrice, LowLevel, VariantIdentity } from './variant-cells';

interface UnitFactsProps {
  readonly units: Partial<UnitSums>;
  readonly children?: ReactNode;
}

function UnitFacts({ units, children }: UnitFactsProps): ReactNode {
  const { onHand, sellable, atCarrier, damaged } = units;
  return (
    <dl className="grid grid-cols-2 gap-3">
      <Fact labelId="inventory.col-shelf">{onHand !== undefined && <Units count={onHand} />}</Fact>
      <Fact labelId="inventory.col-sellable">{sellable !== undefined && <Units count={sellable} />}</Fact>
      <Fact labelId="inventory.col-carrier">{atCarrier !== undefined && <Units count={atCarrier} />}</Fact>
      <Fact labelId="inventory.col-damaged">{damaged !== undefined && <Units count={damaged} />}</Fact>
      {children}
    </dl>
  );
}

interface VariantCardProps {
  readonly item: StockVariantView;
  readonly storeId: string;
  readonly storeName: string | null;
  readonly actions: RowActions;
}

function VariantCard({ item, storeId, storeName, actions }: VariantCardProps): ReactNode {
  return (
    <div data-testid={VARIANT_TEST_ID} className="grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 flex-1 justify-items-start gap-1">
          <VariantIdentity item={item} />
          <StoreName name={storeName} />
          <LowLevel item={item} />
          <Places item={item} />
        </div>
        <VariantActions item={item} storeId={storeId} actions={actions} />
      </div>
      <UnitFacts units={item}>
        {item.price !== undefined && (
          <Fact labelId="inventory.col-price">
            <BuyPrice item={item} />
          </Fact>
        )}
      </UnitFacts>
    </div>
  );
}

function ProductCard({ product, hasSums, openSizes, onToggle, actions }: ProductProps): ReactNode {
  const { productId, storeId, variants } = product;
  const storeName = actions.storeNameOf(storeId);
  const [only] = variants;
  if (variants.length === 1 && only !== undefined) {
    return <VariantCard item={only} storeId={storeId} storeName={storeName} actions={actions} />;
  }
  const isShown = isOpen(openSizes, productId);
  return (
    <div data-testid={PRODUCT_TEST_ID} className="grid gap-3">
      <SizeToggle
        product={product}
        storeName={storeName}
        isOpen={isShown}
        onToggle={() => {
          onToggle(productId);
        }}
      />
      {hasSums && <UnitFacts units={sumsOf(product)} />}
      {isShown && (
        <ul className="grid gap-3">
          {variants.map((item) => (
            <li key={item.id} className="border-t pt-3">
              <VariantCard item={item} storeId={storeId} storeName={null} actions={actions} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function StockCards({ products, ...props }: StockListProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul aria-label={i18n._('inventory.title')} className="grid gap-3 @4xl:hidden">
      {products.map((product) => (
        <li key={product.productId} className="bg-card rounded-lg border p-3">
          <ProductCard {...props} product={product} />
        </li>
      ))}
    </ul>
  );
}
