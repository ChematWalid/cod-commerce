import type { MemberNamesView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { LoadError as LoadFailure, LoadingRows } from './list-states';
import { TapButton } from './tap-button';

export interface ListTexts {
  readonly loadingId: string;
  readonly retryId: string;
  readonly moreId: string;
  readonly errorIdOf: (error: unknown) => string;
  readonly mayRetry: (error: unknown) => boolean;
}

interface WithTexts {
  readonly texts: ListTexts;
}

export interface LoadErrorProps {
  readonly error: unknown;
  readonly onRetry: () => void;
}

function LoadError({ texts, error, onRetry }: LoadErrorProps & WithTexts): ReactNode {
  return (
    <LoadFailure
      messageId={texts.errorIdOf(error)}
      retryId={texts.retryId}
      onRetry={texts.mayRetry(error) ? onRetry : undefined}
    />
  );
}

export interface Answer<T> {
  readonly data: T | undefined;
  readonly error: unknown;
  readonly isError: boolean;
  readonly refetch: () => unknown;
}

export interface LoadedProps<T> {
  readonly answer: Answer<T>;
  readonly children: (data: T) => ReactNode;
}

function Loaded<T>({ texts, answer, children }: LoadedProps<T> & WithTexts): ReactNode {
  if (answer.data !== undefined) return children(answer.data);
  if (answer.isError) return <LoadError texts={texts} error={answer.error} onRetry={() => void answer.refetch()} />;
  return <LoadingRows labelId={texts.loadingId} />;
}

export interface MorePages {
  readonly hasNextPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly isFetchNextPageError: boolean;
  readonly error: unknown;
  readonly fetchNextPage: () => unknown;
}

function ShowMore({ texts, pages }: WithTexts & { readonly pages: MorePages }): ReactNode {
  const { i18n } = useLingui();
  const more = (): void => void pages.fetchNextPage();
  if (pages.isFetchNextPageError) return <LoadError texts={texts} error={pages.error} onRetry={more} />;
  if (!pages.hasNextPage) return null;
  return (
    <div>
      <TapButton
        variant="outline"
        disabled={pages.isFetchingNextPage}
        aria-busy={pages.isFetchingNextPage}
        onClick={more}
      >
        {i18n._(texts.moreId)}
      </TapButton>
    </div>
  );
}

export interface ListedPage<T> {
  readonly rows: readonly T[];
  readonly members?: MemberNamesView;
}

export interface PagedListProps<T, P extends ListedPage<T>> {
  readonly list: Answer<{ readonly pages: readonly P[] }> & MorePages;
  readonly empty: ReactNode;
  readonly above?: (first: P) => ReactNode;
  readonly children: (rows: readonly P['rows'][number][], members: MemberNamesView) => ReactNode;
}

function PagedList<T, P extends ListedPage<T>>(props: PagedListProps<T, P> & WithTexts): ReactNode {
  const { texts, list, empty, above, children } = props;
  return (
    <Loaded texts={texts} answer={list}>
      {({ pages }) => {
        const rows = pages.flatMap((page) => page.rows);
        const [first] = pages;
        if (rows.length === 0 || first === undefined) return empty;
        const members = Object.fromEntries(pages.flatMap((page) => Object.entries(page.members ?? {})));
        return (
          <>
            {above?.(first)}
            {children(rows, members)}
            <ShowMore texts={texts} pages={list} />
          </>
        );
      }}
    </Loaded>
  );
}

/** How a dashboard shows what it reads, in its own words: loading, a failure, and a list with "Show more". */
export const createListParts = (texts: ListTexts) => ({
  LoadError: (props: LoadErrorProps): ReactNode => <LoadError texts={texts} {...props} />,
  Loaded: <T,>(props: LoadedProps<T>): ReactNode => <Loaded texts={texts} {...props} />,
  ShowMore: ({ pages }: { readonly pages: MorePages }): ReactNode => <ShowMore texts={texts} pages={pages} />,
  PagedList: <T, P extends ListedPage<T>>(props: PagedListProps<T, P>): ReactNode => (
    <PagedList texts={texts} {...props} />
  ),
});
