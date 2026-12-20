import { useLingui } from '@lingui/react';
import { Checkbox, Input, Label } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { CHECKBOX_TARGET } from '../constants';

/** One tickable row: `search` is the extra text a search also looks in (the other language's name, a code). */
export interface CheckItem {
  readonly id: string;
  readonly label: string;
  readonly hint?: ReactNode;
  readonly search?: string;
}

interface CheckListProps {
  readonly legend: string;
  readonly items: readonly CheckItem[];
  readonly picked: readonly string[];
  readonly disabled?: boolean;
  /** Shows a search box above the rows; the label is a catalogue id. */
  readonly searchLabelId?: string;
  /** What a picked id missing from `items` is called, so a stale choice stays visible and can be unticked. */
  readonly unknownLabelId: string;
  /** A catalogue id for the sentence shown when there are no rows. */
  readonly emptyId: string;
  readonly onChange: (picked: readonly string[]) => void;
}

const normal = (text: string): string => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();

const matches = ({ label, search = '' }: CheckItem, query: string): boolean =>
  normal(`${label} ${search}`).includes(normal(query));

interface RowProps {
  readonly item: CheckItem;
  readonly id: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onToggle: (on: boolean) => void;
}

function CheckRow({ item, id, checked, disabled, onToggle }: RowProps): ReactNode {
  return (
    <li>
      <Label
        htmlFor={id}
        className="hover:bg-muted flex min-h-9 items-center gap-2 rounded-md px-2 font-normal [overflow-wrap:anywhere]"
      >
        <Checkbox
          id={id}
          className={CHECKBOX_TARGET}
          checked={checked}
          disabled={disabled}
          onCheckedChange={onToggle}
        />
        <bdi>{item.label}</bdi>
        {item.hint !== undefined && <span className="text-muted-foreground ms-auto text-xs">{item.hint}</span>}
      </Label>
    </li>
  );
}

function SearchBox(props: {
  readonly labelId: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <Input
      type="search"
      className="w-full sm:w-64"
      aria-label={i18n._(props.labelId)}
      placeholder={i18n._(props.labelId)}
      value={props.value}
      onChange={(event) => {
        props.onChange(event.target.value);
      }}
    />
  );
}

/** The picked ids that `items` does not hold, as rows called "unknown", so a stale choice can be unticked. */
function withUnknown(props: CheckListProps, unknownLabel: string): readonly CheckItem[] {
  const unknown = props.picked
    .filter((id) => !props.items.some((item) => item.id === id))
    .map((id): CheckItem => ({ id, label: unknownLabel }));
  return [...unknown, ...props.items];
}

/**
 * A group of checkboxes in a box that scrolls on its own, with an optional search. The whole row toggles; the order
 * of `picked` follows the order of `items`, so a saved list does not depend on the order of the clicks.
 */
export function CheckList(props: CheckListProps): ReactNode {
  const { i18n } = useLingui();
  const baseId = useId();
  const [query, setQuery] = useState('');
  const items = withUnknown(props, i18n._(props.unknownLabelId));
  const shown = items.filter((item) => matches(item, query));
  const toggle = (id: string, on: boolean): void => {
    const next = on ? [...props.picked, id] : props.picked.filter((kept) => kept !== id);
    props.onChange(items.map((item) => item.id).filter((itemId) => next.includes(itemId)));
  };
  return (
    <div role="group" aria-label={props.legend} className="grid gap-2">
      {props.searchLabelId !== undefined && (
        <SearchBox labelId={props.searchLabelId} value={query} onChange={setQuery} />
      )}
      {shown.length === 0 ? (
        <p role="status" className="text-muted-foreground text-sm">
          {i18n._(query === '' ? props.emptyId : 'distribution.no-match')}
        </p>
      ) : (
        <ul className="grid max-h-56 gap-0.5 overflow-y-auto rounded-md border p-1 sm:grid-cols-2">
          {shown.map((item) => (
            <CheckRow
              key={item.id}
              item={item}
              id={`${baseId}-${item.id}`}
              checked={props.picked.includes(item.id)}
              disabled={props.disabled === true}
              onToggle={(on) => {
                toggle(item.id, on);
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
