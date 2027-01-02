import { storePathFor } from '@cod/plugin-merchant-shell/shell-api';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import type { RowCommand } from '../components/row-actions';
import { productPathOf } from '../constants';
import type { CatalogProductRowDto } from '../dto';
import type { StockRefusal } from '../model/in-the-way';
import type { StoreScope } from '../queries';
import { useProductCommand } from './use-product-commands';

interface RefusedProduct {
  readonly refusal: StockRefusal;
  readonly productName: string;
}

export function useRowCommands(storeAlias: string, scope: StoreScope | null) {
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState<CatalogProductRowDto | null>(null);
  const [refused, setRefused] = useState<RefusedProduct | null>(null);
  const command = useProductCommand(scope, {
    onStockRefused: (refusal) => {
      setRefused({ refusal, productName: deleting?.title ?? '' });
    },
    onSettled: () => {
      setDeleting(null);
    },
  });
  const onCommand = (action: RowCommand, product: CatalogProductRowDto): void => {
    if (action === 'edit') void navigate({ to: storePathFor(productPathOf(product.id), storeAlias) });
    if (action === 'set-draft') command.mutate({ command: 'set-draft', productId: product.id });
    if (action === 'delete') setDeleting(product);
  };
  return { onCommand, deleting, setDeleting, refused, setRefused, command };
}
