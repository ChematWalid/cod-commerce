import type { StockProductView } from '@cod/shared';
import type { ReactNode } from 'react';
import type { OpenSizes } from '../model/stock-view';
import { StockCards } from './stock-cards';
import { StockTable } from './stock-table';
import type { RowActions } from './variant-actions';

export interface StockListProps {
  readonly products: readonly StockProductView[];
  readonly hasSums: boolean;
  readonly openSizes: OpenSizes;
  readonly onToggle: (productId: string) => void;
  readonly actions: RowActions;
}

export type ProductProps = Omit<StockListProps, 'products'> & { readonly product: StockProductView };

export function StockList(props: StockListProps): ReactNode {
  return (
    <>
      <StockTable {...props} />
      <StockCards {...props} />
    </>
  );
}
