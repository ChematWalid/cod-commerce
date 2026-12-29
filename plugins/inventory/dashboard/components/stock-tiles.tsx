import { formatDzdAmount, type StockSummaryView, type StockTotalView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Skeleton } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { TILES_TEST_ID } from '../constants';
import type { useStockSummary } from '../queries';
import { Units } from './atoms';
import { LoadError } from './list-states';

interface TileProps {
  readonly label: string;
  readonly count: number;
  readonly notes: readonly (string | null)[];
}

function Tile({ label, count, notes }: TileProps): ReactNode {
  return (
    <div className="bg-card grid content-start gap-1 rounded-lg border p-4">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="text-xl font-semibold">
        <Units count={count} />
      </dd>
      {notes.map(
        (note) =>
          note !== null && (
            <dd key={note} className="text-muted-foreground text-xs">
              {note}
            </dd>
          ),
      )}
    </div>
  );
}

function useValueNotes() {
  const { i18n } = useLingui();
  return ({ value, unitsWithoutPrice = 0 }: StockTotalView): readonly (string | null)[] => [
    value === undefined ? null : i18n._('inventory.tile-value', { value: formatDzdAmount(Number(value), i18n.locale) }),
    unitsWithoutPrice === 0 ? null : i18n._('inventory.tile-without-price', { count: unitsWithoutPrice }),
  ];
}

function Tiles({ summary }: { readonly summary: StockSummaryView }): ReactNode {
  const { i18n } = useLingui();
  const notesOf = useValueNotes();
  const { onShelf, sellable, atCarrier, damaged, lowCount, outCount } = summary;
  return (
    <dl data-testid={TILES_TEST_ID} className="grid grid-cols-2 gap-3 @4xl:grid-cols-5">
      <Tile label={i18n._('inventory.tile-shelf')} count={onShelf.units} notes={notesOf(onShelf)} />
      <Tile label={i18n._('inventory.tile-sellable')} count={sellable.units} notes={notesOf(sellable)} />
      <Tile label={i18n._('inventory.tile-carrier')} count={atCarrier.units} notes={notesOf(atCarrier)} />
      <Tile label={i18n._('inventory.tile-damaged')} count={damaged.units} notes={notesOf(damaged)} />
      <Tile
        label={i18n._('inventory.tile-low')}
        count={lowCount}
        notes={[i18n._('inventory.tile-out', { count: outCount })]}
      />
    </dl>
  );
}

export function StockTiles({ summary }: { readonly summary: ReturnType<typeof useStockSummary> }): ReactNode {
  if (summary.data !== undefined) return <Tiles summary={summary.data} />;
  if (summary.isError) return <LoadError error={summary.error} onRetry={() => void summary.refetch()} />;
  return <Skeleton className="h-24 w-full" />;
}
