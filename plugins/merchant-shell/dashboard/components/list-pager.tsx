import { pageCountOf } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { LtrRun } from './ltr-run';

export interface ListPagerProps {
  readonly page: number;
  readonly total: number;
  readonly pageSize: number;
  readonly onPage: (page: number) => void;
  /** The calling plugin's catalogue ids for the two buttons. */
  readonly previousId: string;
  readonly nextId: string;
}

/** Previous and next, shown only when the list holds more than one page. */
export function ListPager({ page, total, pageSize, onPage, previousId, nextId }: ListPagerProps): ReactNode {
  const { i18n } = useLingui();
  const pages = pageCountOf(total, pageSize);
  if (pages === 1) return null;
  return (
    <div className="flex items-center justify-end gap-2 text-sm">
      <Button
        size="sm"
        variant="outline"
        disabled={page <= 1}
        onClick={() => {
          onPage(page - 1);
        }}
      >
        {i18n._(previousId)}
      </Button>
      <LtrRun>{`${String(page)} / ${String(pages)}`}</LtrRun>
      <Button
        size="sm"
        variant="outline"
        disabled={page >= pages}
        onClick={() => {
          onPage(page + 1);
        }}
      >
        {i18n._(nextId)}
      </Button>
    </div>
  );
}
