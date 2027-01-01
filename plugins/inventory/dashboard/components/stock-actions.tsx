import { type StoreScope, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { IMPORT_FORMATS, type ImportFormat } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { STOCK_KEYS } from '../constants';
import { useStockExport } from '../hooks/use-stock-export';
import type { StockPanel } from '../model/stock-search';
import { ALL_STORES } from '../model/url-state';

const FORMAT_LABEL_IDS: Readonly<Record<ImportFormat, string>> = {
  xlsx: 'inventory.export-xlsx',
  csv: 'inventory.export-csv',
};

function ExportMenu({ scope }: { readonly scope: StoreScope }): ReactNode {
  const { i18n } = useLingui();
  const download = useStockExport(scope);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<TapButton variant="outline" disabled={download.isPending} aria-busy={download.isPending} />}
      >
        {i18n._('inventory.export')}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {IMPORT_FORMATS.map((format) => (
          <DropdownMenuItem
            key={format}
            className="min-h-11"
            onClick={() => {
              download.mutate(format);
            }}
          >
            {i18n._(FORMAT_LABEL_IDS[format])}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MissingLink({ isEveryStore }: Pick<StockActionsProps, 'isEveryStore'>): ReactNode {
  const { i18n } = useLingui();
  const search = { stores: isEveryStore ? ALL_STORES : undefined };
  return (
    <TapButton variant="outline" render={<Link to="/inventory/missing" search={search} />}>
      {i18n._('inventory.missing')}
    </TapButton>
  );
}

interface StockActionsProps {
  readonly scope: StoreScope | null;
  readonly held: ReadonlySet<string>;
  readonly isEveryStore: boolean;
  readonly onPanel: (panel: StockPanel) => void;
}

const THIS_STORE_KEYS = [STOCK_KEYS.add, STOCK_KEYS.import, STOCK_KEYS.export];

export function StockActions({ scope, held, isEveryStore, onPanel }: StockActionsProps): ReactNode {
  const { i18n } = useLingui();
  const seesMissing = held.has(STOCK_KEYS.viewMissing);
  const actsOnThisStore = THIS_STORE_KEYS.some((key) => held.has(key));
  if (!seesMissing && !actsOnThisStore) return null;
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {held.has(STOCK_KEYS.add) && (
          <TapButton
            onClick={() => {
              onPanel('add');
            }}
          >
            {i18n._('inventory.add')}
          </TapButton>
        )}
        {held.has(STOCK_KEYS.import) && (
          <TapButton
            variant="outline"
            onClick={() => {
              onPanel('sheet');
            }}
          >
            {i18n._('inventory.sheet')}
          </TapButton>
        )}
        {held.has(STOCK_KEYS.export) && scope !== null && <ExportMenu scope={scope} />}
        {seesMissing && <MissingLink isEveryStore={isEveryStore} />}
      </div>
      {isEveryStore && actsOnThisStore && (
        <p className="text-muted-foreground text-sm">{i18n._('inventory.actions-this-store')}</p>
      )}
    </div>
  );
}
