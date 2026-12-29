import type { ReactNode } from 'react';
import { StockCards } from './stock-cards';
import type { StockListProps } from './stock-list-props';
import { StockTable } from './stock-table';

export function StockList(props: StockListProps): ReactNode {
  return (
    <>
      <StockTable {...props} />
      <StockCards {...props} />
    </>
  );
}
