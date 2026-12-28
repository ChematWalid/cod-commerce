import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { Pager } from '@cod/plugin-merchant-shell/shell-api';
import { type ReactNode, useEffect, useRef } from 'react';
import { PAGE_TEST_ID } from '../constants';
import { useDialogActions } from '../hooks/use-dialog-actions';
import { type ChangeSearch, useReturnsSearch } from '../hooks/use-returns-search';
import { DEFAULT_VIEW, FIRST_PAGE, isNarrowed, pageStep, type ReturnsSearchState } from '../model/returns-search';
import { useProvinces, useReturnsList } from '../queries';
import { EmptyList, LoadError, LoadingRows } from './list-states';
import { ReturnDialogById } from './return-dialog';
import { ReturnsList, type ReturnsListProps } from './returns-list';
import { Toolbar } from './toolbar';

interface ListBodyProps extends Pick<ReturnsListProps, 'canProcess' | 'onOpen'> {
  readonly list: ReturnType<typeof useReturnsList>;
  readonly search: ReturnsSearchState;
  readonly change: ChangeSearch;
  readonly clear: () => void;
}

/** {@link pageStep} of the list's answer, going back to the first page when that is the step. */
function usePageStep(list: ReturnType<typeof useReturnsList>, search: ReturnsSearchState, change: ChangeSearch) {
  const step = pageStep(search, {
    count: list.data?.items.length ?? 0,
    isFetching: list.isFetching,
    isPlaceholder: list.isPlaceholderData,
  });
  const isPastTheEnd = list.data !== undefined && step === 'first-page';
  useEffect(() => {
    if (isPastTheEnd) change(FIRST_PAGE, { replace: true });
  }, [isPastTheEnd, change]);
  return step;
}

/** Loading, error, empty and the rows; the rows shown stay, marked busy, while the next answer loads. */
function ListBody({ list, search, change, clear, ...rows }: ListBodyProps): ReactNode {
  const provinces = useProvinces();
  const step = usePageStep(list, search, change);
  if (list.isError && list.data === undefined) {
    return <LoadError error={list.error} onRetry={() => void list.refetch()} />;
  }
  if (list.data === undefined || step === 'wait' || step === 'first-page') return <LoadingRows />;
  if (step === 'empty') {
    const isQueue = (search.view ?? DEFAULT_VIEW) === DEFAULT_VIEW;
    return <EmptyList narrowed={isNarrowed(search)} isQueue={isQueue} onClear={clear} />;
  }
  return (
    <div aria-busy={list.isFetching} className="grid gap-4">
      {list.isError && <LoadError error={list.error} onRetry={() => void list.refetch()} />}
      <ReturnsList {...rows} rows={list.data.items} wilayas={provinces.data ?? []} />
      <Pager
        labelId="returns.pager"
        previousId="returns.previous"
        nextId="returns.next"
        pageInfo={list.data.pageInfo}
        busy={list.isFetching}
        onPrevious={(before) => {
          change({ before, after: undefined });
        }}
        onNext={(after) => {
          change({ after, before: undefined });
        }}
      />
    </div>
  );
}

/** The returns of the active store and the open return's dialog. */
export function ReturnsScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const { search, change, clear } = useReturnsSearch();
  const list = useReturnsList(scope, search);
  const page = useRef<HTMLDivElement>(null);
  const actions = useDialogActions(scope, () => {
    change({ returnId: undefined });
    // The row the dialog came from may be gone, so focus goes to the page once the dialog has left.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) page.current?.focus();
    });
  });
  return (
    <div ref={page} tabIndex={-1} data-testid={PAGE_TEST_ID} className="@container grid gap-4 outline-none">
      <Toolbar scope={scope} search={search} change={change} />
      <ListBody
        list={list}
        search={search}
        change={change}
        clear={clear}
        canProcess={actions.canProcess}
        onOpen={(returnId) => {
          change({ returnId });
        }}
      />
      {search.returnId !== undefined && <ReturnDialogById key={search.returnId} id={search.returnId} {...actions} />}
    </div>
  );
}
