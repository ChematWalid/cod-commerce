import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Checkbox, Input, Label } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { CHECKBOX_TARGET } from '../constants';
import { type WilayaOption, wilayaOptionsOf, wilayasMatching } from '../model/wilaya-names';

interface WilayaPickerProps {
  /** The schema's range of wilaya numbers. */
  readonly min: number;
  readonly max: number;
  readonly picked: readonly number[];
  readonly disabled: boolean;
  readonly onChange: (picked: readonly number[]) => void;
}

interface RowProps {
  readonly option: WilayaOption;
  readonly id: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onToggle: (on: boolean) => void;
}

/** One wilaya: its name and, quiet and left to right, its code; the whole row toggles it. */
function WilayaRow({ option, id, checked, disabled, onToggle }: RowProps): ReactNode {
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
        <bdi>{option.name}</bdi>
        <span className="text-muted-foreground ms-auto text-xs">
          <LtrRun>{option.code}</LtrRun>
        </span>
      </Label>
    </li>
  );
}

/** What is picked, by name, so it is still visible once the list is scrolled or searched. */
function PickedLine({
  options,
  picked,
}: {
  readonly options: readonly WilayaOption[];
  readonly picked: readonly number[];
}) {
  const { i18n } = useLingui();
  const names = options.filter(({ code }) => picked.includes(Number(code))).map(({ name }) => name);
  if (names.length === 0)
    return <p className="text-muted-foreground text-xs">{i18n._('spam.rule.wilayas-none-picked')}</p>;
  return (
    <p className="text-xs">
      <span className="text-muted-foreground">{i18n._('spam.rule.wilayas-picked', { count: names.length })} </span>
      <bdi>{names.join(' · ')}</bdi>
    </p>
  );
}

function WilayaSearch(props: { value: string; onChange: (value: string) => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Input
      type="search"
      className="w-full sm:w-64"
      aria-label={i18n._('spam.rule.wilayas-search')}
      placeholder={i18n._('spam.rule.wilayas-search')}
      value={props.value}
      onChange={(event) => {
        props.onChange(event.target.value);
      }}
    />
  );
}

/**
 * The wilayas of a "Wilaya is one of" condition: a search over names (either language) and codes, then one tickable
 * row per wilaya, in a box that scrolls on its own.
 */
export function WilayaPicker(props: WilayaPickerProps): ReactNode {
  const { i18n } = useLingui();
  const baseId = useId();
  const [query, setQuery] = useState('');
  const all = wilayaOptionsOf(i18n.locale).filter(({ code }) => Number(code) >= props.min && Number(code) <= props.max);
  const shown = wilayasMatching(all, query);
  const toggle = (code: number, on: boolean): void => {
    const next = on ? [...props.picked, code] : props.picked.filter((kept) => kept !== code);
    props.onChange(all.map((option) => Number(option.code)).filter((number) => next.includes(number)));
  };
  return (
    <div role="group" aria-label={i18n._('spam.rule.value-wilayas')} className="grid gap-2">
      <WilayaSearch value={query} onChange={setQuery} />
      <PickedLine options={all} picked={props.picked} />
      {shown.length === 0 ? (
        <p className="text-muted-foreground text-sm">{i18n._('spam.rule.wilayas-no-match')}</p>
      ) : (
        <ul className="grid max-h-56 gap-0.5 overflow-y-auto rounded-md border p-1 sm:grid-cols-2">
          {shown.map((option) => (
            <WilayaRow
              key={option.code}
              option={option}
              id={`${baseId}-${option.code}`}
              checked={props.picked.includes(Number(option.code))}
              disabled={props.disabled}
              onToggle={(on) => {
                toggle(Number(option.code), on);
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
