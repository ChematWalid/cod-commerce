import { ConfirmDeleteDialog, LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Button, useLocalFormat } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { useSpamPages, useSpamWrite } from '../queries';
import { rowsOf } from './held-bodies';
import { LoadError, LoadingRows, ShowMore } from './list-states';

/** A row of a business-wide spam list: an id to remove it by and when it was added. */
interface ListRow {
  readonly id: string;
  readonly createdAt: string;
}

/** The catalogue ids of one list: its empty sentence, its remove button and the confirmation. */
export interface SpamListMessageIds {
  readonly empty: string;
  readonly remove: string;
  readonly confirmTitle: string;
  readonly confirmBody: string;
}

interface SpamListBlockProps<Row extends ListRow> {
  /** The collection's path: `GET` lists it, `DELETE <path>/<id>` removes a row. */
  readonly path: string;
  /** How a row names itself in its line and in the confirmation (`{name}`). */
  readonly nameOf: (row: Row) => string;
  /** What else the line says, such as why a number is blocked. */
  readonly detailOf?: (row: Row) => string;
  readonly messageIds: SpamListMessageIds;
}

function Line<Row extends ListRow>(props: SpamListBlockProps<Row> & { row: Row; onRemove: (row: Row) => void }) {
  const { i18n } = useLingui();
  const { formatDate } = useLocalFormat();
  const { row } = props;
  const name = props.nameOf(row);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="grid gap-0.5">
        <bdi className="font-medium [overflow-wrap:anywhere]">
          <LtrRun>{name}</LtrRun>
        </bdi>
        <span className="text-muted-foreground text-xs">
          {props.detailOf === undefined ? null : `${props.detailOf(row)} · `}
          <time dateTime={row.createdAt}>{formatDate(row.createdAt, { dateStyle: 'medium' })}</time>
        </span>
      </div>
      <Button
        size="sm"
        variant="outline"
        aria-label={`${i18n._(props.messageIds.remove)}: ${name}`}
        onClick={() => {
          props.onRemove(row);
        }}
      >
        {i18n._(props.messageIds.remove)}
      </Button>
    </li>
  );
}

/** Asks before a row leaves its list, then removes it; the dialog closes either way, a refusal shows as a toast. */
function RemoveDialog<Row extends ListRow>(props: {
  readonly list: SpamListBlockProps<Row>;
  readonly row: Row | null;
  readonly onClose: () => void;
}): ReactNode {
  const remove = useSpamWrite();
  const { list } = props;
  return (
    <ConfirmDeleteDialog
      item={props.row}
      nameOf={list.nameOf}
      messageIds={{
        title: list.messageIds.confirmTitle,
        body: list.messageIds.confirmBody,
        cancel: 'spam.cancel',
        confirm: list.messageIds.remove,
      }}
      pending={remove.isPending}
      onConfirm={(row) => {
        const path = `${list.path}/${encodeURIComponent(row.id)}`;
        remove.mutate({ path, method: 'DELETE' }, { onSettled: props.onClose });
      }}
      onClose={props.onClose}
    />
  );
}

/** A business-wide list of the spam settings (trusted devices, never-hold numbers, blocks): rows, remove, more. */
export function SpamListBlock<Row extends ListRow>(props: SpamListBlockProps<Row>): ReactNode {
  const { i18n } = useLingui();
  const query = useSpamPages<Row>(props.path);
  const [removing, setRemoving] = useState<Row | null>(null);
  if (query.isError) return <LoadError error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data === undefined) return <LoadingRows />;
  const rows = rowsOf(query);
  if (rows.length === 0) return <p className="text-muted-foreground text-sm">{i18n._(props.messageIds.empty)}</p>;
  return (
    <div className="grid gap-2" aria-busy={query.isFetching}>
      <ul className="divide-y">
        {rows.map((row) => (
          <Line key={row.id} {...props} row={row} onRemove={setRemoving} />
        ))}
      </ul>
      <ShowMore
        hasMore={query.hasNextPage}
        loading={query.isFetchingNextPage}
        onMore={() => void query.fetchNextPage()}
      />
      <RemoveDialog
        list={props}
        row={removing}
        onClose={() => {
          setRemoving(null);
        }}
      />
    </div>
  );
}
