import type { StockVariantView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { PRODUCT_TEST_ID, VARIANT_TEST_ID } from '../constants';
import { isOpen, showsActions, showsPrices, sumsOf, type UnitSums } from '../model/stock-view';
import { StoreName, Units } from './atoms';
import { Places } from './places';
import { SizeToggle } from './size-toggle';
import type { ProductProps, StockListProps } from './stock-list-props';
import { type RowActions, VariantActions } from './variant-actions';
import { BuyPrice, LowLevel, VariantIdentity } from './variant-cells';

const CELL = 'whitespace-normal align-top';
const NUMBER = `${CELL} text-end`;
const UNIT_COLUMNS = ['onHand', 'sellable', 'atCarrier', 'damaged'] as const satisfies readonly (keyof UnitSums)[];
const COLUMN_LABEL_IDS: Readonly<Record<keyof UnitSums, string>> = {
  onHand: 'inventory.col-shelf',
  sellable: 'inventory.col-sellable',
  atCarrier: 'inventory.col-carrier',
  damaged: 'inventory.col-damaged',
};

function UnitCells({ units }: { readonly units: Partial<UnitSums> | null }): ReactNode {
  return UNIT_COLUMNS.map((column) => {
    const count = units?.[column];
    return (
      <TableCell key={column} className={NUMBER}>
        {count !== undefined && <Units count={count} />}
      </TableCell>
    );
  });
}

interface VariantRowProps {
  readonly item: StockVariantView;
  readonly storeId: string;
  readonly isSize: boolean;
  readonly hasPrices: boolean;
  readonly hasActions: boolean;
  readonly actions: RowActions;
}

function VariantRow({ item, storeId, isSize, hasPrices, hasActions, actions }: VariantRowProps): ReactNode {
  return (
    <TableRow data-testid={VARIANT_TEST_ID}>
      <TableCell className={isSize ? `${CELL} ps-8` : CELL}>
        <VariantIdentity item={item} />
        {!isSize && <StoreName name={actions.storeNameOf(storeId)} />}
        <div>
          <LowLevel item={item} />
        </div>
        <Places item={item} />
      </TableCell>
      <UnitCells units={item} />
      {hasPrices && (
        <TableCell className={NUMBER}>
          <BuyPrice item={item} />
        </TableCell>
      )}
      {hasActions && (
        <TableCell className={NUMBER}>
          <VariantActions item={item} storeId={storeId} actions={actions} />
        </TableCell>
      )}
    </TableRow>
  );
}

type ProductRowsProps = ProductProps & Pick<VariantRowProps, 'hasPrices' | 'hasActions'>;

function ProductRows(props: ProductRowsProps): ReactNode {
  const { product, hasSums, openSizes, onToggle, actions, hasPrices, hasActions } = props;
  const columnsLeft = Number(hasPrices) + Number(hasActions);
  const { productId, storeId, variants } = product;
  const isSized = variants.length > 1;
  const isShown = !isSized || isOpen(openSizes, productId);
  return (
    <>
      {isSized && (
        <TableRow data-testid={PRODUCT_TEST_ID}>
          <TableCell className={CELL}>
            <SizeToggle
              product={product}
              storeName={actions.storeNameOf(storeId)}
              isOpen={isShown}
              onToggle={() => {
                onToggle(productId);
              }}
            />
          </TableCell>
          <UnitCells units={hasSums ? sumsOf(product) : null} />
          {columnsLeft > 0 && <TableCell colSpan={columnsLeft} />}
        </TableRow>
      )}
      {isShown &&
        variants.map((item) => (
          <VariantRow key={item.id} {...{ item, storeId, isSize: isSized, hasPrices, hasActions, actions }} />
        ))}
    </>
  );
}

export function StockTable({ products, ...props }: StockListProps): ReactNode {
  const { i18n } = useLingui();
  const hasPrices = showsPrices(products);
  const hasActions = showsActions(products, props.actions);
  return (
    <div className="hidden @4xl:block">
      <Table aria-label={i18n._('inventory.title')}>
        <TableHeader>
          <TableRow>
            <TableHead className="text-start">{i18n._('inventory.col-product')}</TableHead>
            {UNIT_COLUMNS.map((column) => (
              <TableHead key={column} className="text-end">
                {i18n._(COLUMN_LABEL_IDS[column])}
              </TableHead>
            ))}
            {hasPrices && <TableHead className="text-end">{i18n._('inventory.col-price')}</TableHead>}
            {hasActions && (
              <TableHead className="text-end">
                <span className="sr-only">{i18n._('inventory.col-actions')}</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {products.map((product) => (
            <ProductRows key={product.productId} {...{ ...props, product, hasPrices, hasActions }} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
