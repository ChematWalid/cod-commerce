import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { ReturnRow } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { resultOf } from '../model/split';
import { ArrivedFirst } from './arrived-first';
import { FromPacks, ProductName } from './atoms';
import { ItemsCell } from './cells';

interface ReadOnlyReturnProps {
  readonly row: ReturnRow;
  readonly scope: StoreScope | null;
  readonly canProcess: boolean;
}

/** Where a processed return's units went, or what an open one expects for someone who may not process it. */
export function ReadOnlyReturn({ row, scope, canProcess }: ReadOnlyReturnProps): ReactNode {
  const { i18n } = useLingui();
  if (row.processedAt === null) return <ItemsCell row={row} />;
  return (
    <ul className="grid gap-3 text-sm">
      {resultOf(row).map((line) => (
        <li key={line.variantId} className="grid gap-1 border-b pb-2 last:border-b-0">
          <span className="font-medium">
            <ProductName label={line.label} />
            <FromPacks packs={line.packs} />
          </span>
          <span className="tabular-nums">
            {i18n._('returns.split', { restock: line.restockQty, damaged: line.damagedQty })}
            {line.missingQty > 0 && ` · ${i18n._('returns.split-missing', { missing: line.missingQty })}`}
          </span>
          <ArrivedFirst scope={scope} returnId={row.id} line={line} canProcess={canProcess} />
        </li>
      ))}
    </ul>
  );
}
