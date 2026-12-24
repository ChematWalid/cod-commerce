import { MAX_LINE_QUANTITY } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button, Input } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';

interface QuantityInputProps {
  readonly name: string;
  readonly value: number;
  readonly disabled: boolean;
  readonly onValue: (value: number) => void;
  /** 0 where a line may be left out. */
  readonly min?: number;
  readonly max?: number;
}

/** One to three digits: what a quantity may be typed as. */
const WHOLE_QUANTITY = /^\d{1,3}$/;

interface StepButtonProps {
  readonly labelId: string;
  readonly symbol: string;
  readonly by: number;
  readonly disabled: boolean;
  readonly onStep: (by: number) => void;
}

function StepButton({ labelId, symbol, by, disabled, onStep }: StepButtonProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <Button
      type="button"
      variant="outline"
      className="size-11 shrink-0 p-0"
      disabled={disabled}
      aria-label={i18n._(labelId)}
      onClick={() => {
        onStep(by);
      }}
    >
      <span aria-hidden>{symbol}</span>
    </Button>
  );
}

interface CountFieldProps {
  readonly min: number;
  readonly max: number;
  readonly value: number;
  readonly disabled: boolean;
  readonly onValue: (value: number) => void;
}

/** The typed number: kept as text while the agent types, and shown as the real quantity once the field is left. */
function CountField({ min, max, value, disabled, onValue }: CountFieldProps): ReactNode {
  const { i18n } = useLingui();
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <Input
      type="text"
      inputMode="numeric"
      dir="ltr"
      className="min-h-11 w-16 text-center tabular-nums"
      aria-label={i18n._('order-ops.form-quantity')}
      value={typed ?? String(value)}
      disabled={disabled}
      onChange={(event) => {
        setTyped(event.target.value);
        const typedValue = Number(event.target.value);
        if (WHOLE_QUANTITY.test(event.target.value) && typedValue >= min) onValue(Math.min(max, typedValue));
      }}
      onBlur={() => {
        setTyped(null);
      }}
    />
  );
}

/** A quantity stepper: minus, a typed number, plus; every target 44 px. */
export function QuantityInput(props: QuantityInputProps): ReactNode {
  const { name, value, disabled, onValue, min = 1, max = MAX_LINE_QUANTITY } = props;
  const { i18n } = useLingui();
  const step = (by: number): void => {
    onValue(Math.min(max, Math.max(min, value + by)));
  };
  return (
    <div role="group" aria-label={i18n._('order-ops.form-quantity-of', { name })} className="flex items-center gap-1">
      <StepButton
        labelId="order-ops.form-quantity-less"
        symbol="−"
        by={-1}
        disabled={disabled || value <= min}
        onStep={step}
      />
      <CountField min={min} max={max} value={value} disabled={disabled} onValue={onValue} />
      <StepButton
        labelId="order-ops.form-quantity-more"
        symbol="+"
        by={1}
        disabled={disabled || value >= max}
        onStep={step}
      />
    </div>
  );
}
