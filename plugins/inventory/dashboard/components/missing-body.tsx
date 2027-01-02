import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { MissingUnitsView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { EmptyState } from '@vendure/dashboard';
import { type ReactNode, useRef, useState } from 'react';
import { usePageStep } from '../hooks/use-page-step';
import type { SearchState } from '../hooks/use-search-state';
import { kindOf, type MissingSearch, NO_FILTERS } from '../model/missing-search';
import type { useMissingUnits } from '../queries';
import { LoadError, LoadingRows, NoMatch, Pages } from './list-states';
import type { MissingActions } from './missing-cells';
import { MissingList } from './missing-list';
import { SettleDialog } from './settle-dialog';

const NOTHING_IDS = {
  missing: { title: 'inventory.no-missing-title', body: 'inventory.no-missing-body' },
  'written-off': { title: 'inventory.no-written-off-title', body: 'inventory.no-written-off-body' },
} as const;

function NothingOpen({ search, change }: SearchState<MissingSearch>): ReactNode {
  const { i18n } = useLingui();
  if (search.carrier !== undefined) {
    return (
      <NoMatch
        onClear={() => {
          change(NO_FILTERS);
        }}
      />
    );
  }
  const ids = NOTHING_IDS[kindOf(search)];
  return <EmptyState title={i18n._(ids.title)} description={i18n._(ids.body)} />;
}

interface MissingRowsProps extends SearchState<MissingSearch> {
  readonly page: ReturnType<typeof useMissingUnits>;
  readonly actions: MissingActions;
}

function MissingRows({ page, search, change, actions }: MissingRowsProps): ReactNode {
  const step = usePageStep(page, { search, change });
  const retry = () => void page.refetch();
  if (page.isError && page.data === undefined) return <LoadError error={page.error} onRetry={retry} />;
  if (page.data === undefined || step === 'wait' || step === 'first-page') return <LoadingRows />;
  if (step === 'empty') return <NothingOpen search={search} change={change} />;
  return (
    <>
      {page.isError && <LoadError error={page.error} onRetry={retry} />}
      <MissingList items={page.data.items} actions={actions} />
      <Pages pageInfo={page.data.pageInfo} isBusy={page.isFetching} onPage={change} />
    </>
  );
}

interface MissingBodyProps extends SearchState<MissingSearch> {
  readonly scope: StoreScope | null;
  readonly held: ReadonlySet<string>;
  readonly page: ReturnType<typeof useMissingUnits>;
  readonly actions: Omit<MissingActions, 'isBusy' | 'onSettle'>;
}

export function MissingBody({ scope, held, page, search, change, actions }: MissingBodyProps): ReactNode {
  const list = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState<MissingUnitsView | null>(null);
  return (
    <div ref={list} tabIndex={-1} aria-busy={page.isFetching} className="grid grid-cols-1 gap-4 outline-none">
      <MissingRows
        {...{ page, search, change }}
        actions={{ ...actions, isBusy: page.isPlaceholderData, onSettle: setOpened }}
      />
      {opened !== null && (
        <SettleDialog
          scope={scope}
          held={held}
          from={kindOf(search)}
          opened={opened}
          now={page.data?.items.find(({ id }) => id === opened.id)}
          list={list}
          onClose={() => {
            setOpened(null);
          }}
        />
      )}
    </div>
  );
}
