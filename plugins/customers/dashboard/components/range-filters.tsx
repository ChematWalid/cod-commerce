import { useLingui } from '@lingui/react';
import { Input, Label } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import type { ListState } from '../model/list-state';

interface Range {
  readonly labelId: string;
  readonly type: 'number' | 'date';
  readonly from: keyof ListState;
  readonly to: keyof ListState;
}

/** The ranges under "More filters": which two state fields each edits. */
const RANGES: readonly Range[] = [
  { labelId: 'customers.filter-orders', type: 'number', from: 'ordersMin', to: 'ordersMax' },
  { labelId: 'customers.filter-returns', type: 'number', from: 'returnsMin', to: 'returnsMax' },
  { labelId: 'customers.filter-spent', type: 'number', from: 'spentMin', to: 'spentMax' },
  { labelId: 'customers.filter-last-order', type: 'date', from: 'lastOrderFrom', to: 'lastOrderTo' },
];

/** A date field needs this much room for its format and picker; a pair of them wraps instead of overflowing the card. */
const DATE_BOUND_MIN = 'min-w-36';

interface BoundProps {
  readonly id: string;
  readonly label: string;
  readonly type: Range['type'];
  readonly value: string;
  readonly onValue: (value: string) => void;
}

/** One bound of a range, named for screen readers by its range and side. */
function Bound({ id, label, type, value, onValue }: BoundProps): ReactNode {
  const numeric = type === 'number' ? { min: 0, inputMode: 'numeric' as const } : {};
  return (
    <>
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      <Input
        id={id}
        type={type}
        className={type === 'date' ? DATE_BOUND_MIN : 'min-w-0'}
        value={value}
        {...numeric}
        onChange={(event) => {
          onValue(event.target.value);
        }}
      />
    </>
  );
}

interface RangeFieldsProps {
  readonly range: Range;
  readonly state: ListState;
  readonly onChange: (change: Partial<ListState>) => void;
}

function RangeFields({ range, state, onChange }: RangeFieldsProps): ReactNode {
  const { i18n } = useLingui();
  const fromId = useId();
  const toId = useId();
  const name = i18n._(range.labelId);
  return (
    <fieldset className="grid min-w-0 gap-1">
      <legend className="text-sm font-medium">{name}</legend>
      <div className="flex flex-wrap items-center gap-2">
        <Bound
          id={fromId}
          label={i18n._('customers.range-from', { name })}
          type={range.type}
          value={String(state[range.from])}
          onValue={(value) => {
            onChange({ [range.from]: value });
          }}
        />
        <Bound
          id={toId}
          label={i18n._('customers.range-to', { name })}
          type={range.type}
          value={String(state[range.to])}
          onValue={(value) => {
            onChange({ [range.to]: value });
          }}
        />
      </div>
    </fieldset>
  );
}

/** Orders, returns, spent and last-order ranges, folded away so the toolbar stays one row. */
export function MoreFilters({ state, onChange }: Omit<RangeFieldsProps, 'range'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <details className="rounded-lg border p-3">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
        {i18n._('customers.more-filters')}
      </summary>
      <div className="grid gap-4 pt-3 sm:grid-cols-2 lg:grid-cols-4">
        {RANGES.map((range) => (
          <RangeFields key={range.labelId} range={range} state={state} onChange={onChange} />
        ))}
      </div>
    </details>
  );
}
