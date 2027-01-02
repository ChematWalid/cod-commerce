import { ActionButton, OrderLink } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, type StockEntryView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useLocalFormat } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import {
  type CorrectableEntry,
  type CorrectionReach,
  correctionWordsOf,
  isCorrectable,
} from '../model/correct-entry-form';
import {
  authorOf,
  BUCKET_LABEL_IDS,
  changeOf,
  countedWordsOf,
  otherOptionIdOf,
  reasonLabelIdOf,
  signOf,
} from '../model/entry-view';
import { ItemName, Money, Said, Sku, StoreName, Units } from './atoms';

export interface EntryProps {
  readonly entry: StockEntryView;
}

export interface Correcting extends CorrectionReach {
  readonly onCorrect: (entry: CorrectableEntry) => void;
}

export function When({ entry }: EntryProps): ReactNode {
  const { formatDate } = useLocalFormat();
  return (
    <time dateTime={entry.recordedAt}>{formatDate(entry.recordedAt, { dateStyle: 'medium', timeStyle: 'short' })}</time>
  );
}

export function EntryItem({ entry, storeName }: EntryProps & { readonly storeName: string | null }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <ItemName>{entry.itemName}</ItemName>
      </span>
      {entry.itemSku === null ? (
        <span className="text-muted-foreground text-xs">{i18n._('inventory.entry-packaging')}</span>
      ) : (
        <Sku sku={entry.itemSku} />
      )}
      <StoreName name={storeName} />
    </div>
  );
}

export function EntryChanged({ entry }: EntryProps): ReactNode {
  const { i18n } = useLingui();
  const change = changeOf(entry);
  if (change.kind === 'words') return <Said words={change.words} />;
  if (change.kind === 'price') {
    return (
      <div className="grid gap-1">
        <span>
          {i18n._('inventory.entry-price-now')} <Money amount={change.to} />
        </span>
        {change.from !== null && (
          <span className="text-muted-foreground text-xs">
            {i18n._('inventory.entry-price-before')} <Money amount={change.from} />
          </span>
        )}
      </div>
    );
  }
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <Units count={change.quantity} sign={signOf(entry)} />
      </span>
      <span className="text-muted-foreground text-xs">{i18n._(BUCKET_LABEL_IDS[entry.bucket])}</span>
    </div>
  );
}

function EntryLocation({ entry }: EntryProps): ReactNode {
  const { i18n } = useLingui();
  const { location } = entry;
  if (location === undefined) return null;
  const { name, transfer, closed } = location;
  return (
    <span className="text-muted-foreground text-sm [overflow-wrap:anywhere]">
      {transfer === null
        ? i18n._('inventory.entry-at', { location: isolateName(name) })
        : i18n._('inventory.entry-from-to', { from: isolateName(transfer.from), to: isolateName(transfer.to) })}
      {closed !== null && (
        <span className="block">{i18n._('inventory.entry-closed', { location: isolateName(closed) })}</span>
      )}
    </span>
  );
}

function CorrectAction({ entry, correcting }: EntryProps & { readonly correcting: Correcting }): ReactNode {
  if (!isCorrectable(entry, correcting)) return null;
  return (
    <ActionButton
      labelId="inventory.correct-units"
      of={entry.itemName}
      onPress={() => {
        correcting.onCorrect(entry);
      }}
    />
  );
}

function CountedShipments({ entry }: EntryProps): ReactNode {
  return (entry.countedShipments ?? []).map((shipment, index) => (
    <span key={shipment.order?.id ?? index} className="text-muted-foreground text-sm [overflow-wrap:anywhere]">
      <Said words={countedWordsOf(shipment)} />
    </span>
  ));
}

export function EntryReason({ entry, correcting }: EntryProps & { readonly correcting: Correcting }): ReactNode {
  const { i18n } = useLingui();
  const correction = correctionWordsOf(entry, i18n.locale);
  return (
    <div className="grid justify-items-start gap-1">
      <span>{i18n._(reasonLabelIdOf(entry))}</span>
      {correction !== null && (
        <span className="text-muted-foreground text-sm">
          <Said words={correction} />
        </span>
      )}
      {entry.otherOption !== undefined && (
        <span className="text-muted-foreground text-sm [overflow-wrap:anywhere]">
          {i18n._(otherOptionIdOf(entry), { option: isolateName(entry.otherOption) })}
        </span>
      )}
      {entry.isAlreadyPaid === true && (
        <span className="text-muted-foreground text-sm">{i18n._('inventory.already-paid')}</span>
      )}
      {entry.note !== null && (
        <span className="text-muted-foreground text-sm">
          <ItemName>{entry.note}</ItemName>
        </span>
      )}
      <CountedShipments entry={entry} />
      <EntryLocation entry={entry} />
      <OrderLink order={entry.order} />
      <CorrectAction entry={entry} correcting={correcting} />
    </div>
  );
}

export function EntryAuthor({ entry }: EntryProps): ReactNode {
  const author = authorOf(entry);
  return typeof author === 'string' ? <ItemName>{author}</ItemName> : <Said words={author} />;
}

export function EntryPrice({ entry }: EntryProps): ReactNode {
  return typeof entry.price === 'number' ? <Money amount={entry.price} /> : null;
}
