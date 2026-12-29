import type { StockSheetProblem } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { SHEET_LEFT_OUT_TEST_ID } from '../constants';
import { useWords } from '../hooks/use-words';
import { leftOutWordsOf } from '../model/left-out';
import { PagedRows, RowIdentity } from './sheet-rows';

export function LeftOutRows({ rows }: { readonly rows: readonly StockSheetProblem[] }): ReactNode {
  const { i18n } = useLingui();
  const { say, language } = useWords();
  if (rows.length === 0) return null;
  const title = i18n._('inventory.sheet-left-out', { count: rows.length });
  return (
    <section data-testid={SHEET_LEFT_OUT_TEST_ID} className="grid grid-cols-1 gap-2">
      <h3 className="font-semibold">{title}</h3>
      <p className="text-muted-foreground text-sm">{i18n._('inventory.sheet-left-out-hint')}</p>
      <PagedRows label={title} rows={rows}>
        {(row) => (
          <>
            <RowIdentity row={row} />
            <p className="text-sm">{say(leftOutWordsOf(row, language))}</p>
          </>
        )}
      </PagedRows>
    </section>
  );
}
