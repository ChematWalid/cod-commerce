import type { StockProductView } from '@cod/shared';
import type { OpenSizes } from '../model/stock-view';
import type { RowActions } from './variant-actions';

export interface StockListProps {
  readonly products: readonly StockProductView[];
  readonly hasSums: boolean;
  readonly openSizes: OpenSizes;
  readonly onToggle: (productId: string) => void;
  readonly actions: RowActions;
}

export type ProductProps = Omit<StockListProps, 'products'> & { readonly product: StockProductView };
