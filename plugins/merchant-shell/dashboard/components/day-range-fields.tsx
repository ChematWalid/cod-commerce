import type { ReactNode } from 'react';
import { DateField } from './fields';

interface DayRangeFieldsProps {
  readonly labels: { readonly from: string; readonly to: string };
  readonly from: string | undefined;
  readonly to: string | undefined;
  readonly onChange: (change: { readonly from?: string | undefined } | { readonly to?: string | undefined }) => void;
}

/** The first and the last day of a range, each at most as far as the other. */
export function DayRangeFields({ labels, from, to, onChange }: DayRangeFieldsProps): ReactNode {
  return (
    <>
      <DateField
        label={labels.from}
        value={from}
        max={to}
        onChange={(day) => {
          onChange({ from: day });
        }}
      />
      <DateField
        label={labels.to}
        value={to}
        min={from}
        onChange={(day) => {
          onChange({ to: day });
        }}
      />
    </>
  );
}
