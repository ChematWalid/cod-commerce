import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Button, Input } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { entriesOf, withEntries } from '../model/rule-list';

const stringsOf = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

interface StringListEditorProps {
  readonly value: unknown;
  /** The name of the list, for the input and the remove buttons. */
  readonly label: string;
  readonly disabled: boolean;
  /** Phones and prefixes keep their reading order inside Arabic text. */
  readonly ltr: boolean;
  /** The schema's cap on a list's values. */
  readonly max: number;
  readonly onChange: (value: readonly string[]) => void;
}

function Chip(props: {
  readonly text: string;
  readonly ltr: boolean;
  readonly disabled: boolean;
  readonly onRemove: () => void;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <li className="bg-muted flex items-center gap-1 rounded-md ps-2">
      <bdi className="text-sm [overflow-wrap:anywhere]">{props.ltr ? <LtrRun>{props.text}</LtrRun> : props.text}</bdi>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        aria-label={i18n._('spam.rule.value-remove', { value: props.text })}
        disabled={props.disabled}
        onClick={props.onRemove}
      >
        ×
      </Button>
    </li>
  );
}

function ChipList(props: StringListEditorProps & { readonly items: readonly string[] }): ReactNode {
  if (props.items.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1">
      {props.items.map((text) => (
        <Chip
          key={text}
          text={text}
          ltr={props.ltr}
          disabled={props.disabled}
          onRemove={() => {
            props.onChange(props.items.filter((item) => item !== text));
          }}
        />
      ))}
    </ul>
  );
}

interface EntryInputProps {
  readonly label: string;
  readonly hintId: string;
  readonly ltr: boolean;
  readonly disabled: boolean;
  readonly onAdd: (text: string) => void;
}

/** The box a value is typed in: Enter or Add takes it, and pasted lines or comma-separated text become several. */
function EntryInput(props: EntryInputProps): ReactNode {
  const [typed, setTyped] = useState('');
  const add = (text: string): void => {
    props.onAdd(text);
    setTyped('');
  };
  return (
    <div className="flex gap-2">
      <Input
        aria-label={props.label}
        aria-describedby={props.hintId}
        dir={props.ltr ? 'ltr' : undefined}
        disabled={props.disabled}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          add(typed);
        }}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData('text');
          // A paste of one value is typed in as usual; several are added at once.
          if (entriesOf(pasted).length > 1) {
            event.preventDefault();
            add(`${typed},${pasted}`);
          }
        }}
      />
      <AddEntryButton
        disabled={props.disabled || typed.trim() === ''}
        onClick={() => {
          add(typed);
        }}
      />
    </div>
  );
}

function AddEntryButton(props: { readonly disabled: boolean; readonly onClick: () => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Button type="button" variant="outline" disabled={props.disabled} onClick={props.onClick}>
      {i18n._('spam.rule.value-add')}
    </Button>
  );
}

/** Texts, phone numbers or prefixes: typed or pasted, one chip each; what a value may be is the server's call. */
export function StringListEditor(props: StringListEditorProps): ReactNode {
  const { i18n } = useLingui();
  const hintId = useId();
  const items = stringsOf(props.value);
  const full = items.length >= props.max;
  return (
    <div className="grid gap-2">
      <ChipList {...props} items={items} />
      <EntryInput
        label={props.label}
        hintId={hintId}
        ltr={props.ltr}
        disabled={props.disabled || full}
        onAdd={(text) => {
          const next = withEntries(items, entriesOf(text));
          if (next.length > items.length) props.onChange(next.slice(0, props.max));
        }}
      />
      <p id={hintId} className="text-muted-foreground text-xs">
        {i18n._(full ? 'spam.rule.list-full' : 'spam.rule.list-hint', { max: props.max })}
      </p>
    </div>
  );
}

interface ToggleGridProps<Id extends string | number> {
  readonly label: string;
  readonly options: readonly Id[];
  readonly picked: readonly Id[];
  readonly disabled: boolean;
  readonly textOf: (id: Id) => ReactNode;
  readonly onChange: (picked: readonly Id[]) => void;
  /** A long list scrolls inside its own box. */
  readonly scrolls?: boolean;
}

/** Fixed options, each a pressable chip: the options of a list value, or the wilayas of the schema's range. */
export function ToggleGrid<Id extends string | number>(props: ToggleGridProps<Id>): ReactNode {
  const toggle = (id: Id): void => {
    const next = props.picked.includes(id) ? props.picked.filter((kept) => kept !== id) : [...props.picked, id];
    props.onChange(props.options.filter((option) => next.includes(option)));
  };
  return (
    <div
      role="group"
      aria-label={props.label}
      className={`flex flex-wrap gap-1 ${props.scrolls === true ? 'max-h-56 overflow-y-auto' : ''}`}
    >
      {props.options.map((id) => (
        <Button
          key={id}
          type="button"
          size="sm"
          className="min-w-11"
          variant={props.picked.includes(id) ? 'default' : 'outline'}
          aria-pressed={props.picked.includes(id)}
          disabled={props.disabled}
          onClick={() => {
            toggle(id);
          }}
        >
          {props.textOf(id)}
        </Button>
      ))}
    </div>
  );
}
