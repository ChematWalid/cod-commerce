import type { MemberNamesView } from '@cod/shared';
import type { ReactNode } from 'react';
import { membersOf, type PagesQuery } from '../queries';
import { Loaded, ShowMore } from './list-states';

interface NamedPage<T> {
  readonly rows: readonly T[];
  readonly nextCursor: string | null;
  readonly members: MemberNamesView;
}

interface PagedListProps<T, P extends NamedPage<T>> {
  readonly list: PagesQuery<P>;
  readonly empty: ReactNode;
  readonly above?: (first: P) => ReactNode;
  readonly children: (rows: readonly P['rows'][number][], members: MemberNamesView) => ReactNode;
}

export function PagedList<T, P extends NamedPage<T>>(props: PagedListProps<T, P>): ReactNode {
  const { list, empty, above, children } = props;
  return (
    <Loaded answer={list}>
      {({ pages }) => {
        const rows = pages.flatMap((page) => page.rows);
        const [first] = pages;
        if (rows.length === 0 || first === undefined) return empty;
        return (
          <>
            {above?.(first)}
            {children(rows, membersOf(pages))}
            <ShowMore pages={list} />
          </>
        );
      }}
    </Loaded>
  );
}
