import { useLingui } from '@lingui/react';
import { Input, Label } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { countOf } from '../model/split';

interface QuantityFieldProps {
  readonly label: string;
  /** The product the field is about, for a screen reader moving between fields. */
  readonly product: string;
  readonly value: number;
  readonly max: number;
  readonly hint?: string | undefined;
  /** Said instead of a field that can hold nothing. */
  readonly fullHint?: string;
  readonly onChange: (value: number) => void;
}

/**
 * A count that stays between nothing and `max`, and says when it had to be held. The hint is kept with the value it was
 * said for, so a value changed from elsewhere, as by an undone scan, drops it.
 */
export function QuantityField(props: QuantityFieldProps): ReactNode {
  const { label, product, value, max, hint, fullHint, onChange } = props;
  const { i18n } = useLingui();
  const id = useId();
  const [heldAt, setHeldAt] = useState<number | null>(null);
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={id}>
        {label}
        <span className="sr-only"> {product}</span>
      </Label>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        dir="ltr"
        className="min-h-11 w-24 tabular-nums"
        aria-describedby={`${id}-hint`}
        value={String(value)}
        onFocus={(event) => {
          event.target.select();
        }}
        onChange={(event) => {
          const count = countOf(event.target.value, max);
          if (count === null) return;
          if (count === 'too-long') {
            setHeldAt(value);
            return;
          }
          setHeldAt(count.clamped ? count.value : null);
          onChange(count.value);
        }}
      />
      <div id={`${id}-hint`} className="text-muted-foreground text-xs">
        {hint !== undefined && <p>{hint}</p>}
        <p role="status">{max === 0 ? fullHint : heldAt === value && i18n._('returns.at-most', { max })}</p>
      </div>
    </div>
  );
}
