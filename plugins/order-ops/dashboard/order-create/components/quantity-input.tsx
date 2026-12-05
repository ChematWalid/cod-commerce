import { MAX_LINE_QUANTITY } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button, Input } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';

interface QuantityInputProps {
  readonly name: string;
  readonly value: number;
  readonly disabled: boolean;
  readonly onValue: (value: number) => void;
}

/** One to three digits, never zero: what a quantity may be typed as. */
const WHOLE_QUANTITY = /^(?!0+$)\d{1,3}$/;

const clamped = (value: number): number => Math.min(MAX_LINE_QUANTITY, Math.max(1, value));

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
  readonly value: number;
  readonly disabled: boolean;
  readonly onValue: (value: number) => void;
}

/** The typed number: kept as text while the agent types, and shown as the real quantity once the field is left. */
function CountField({ value, disabled, onValue }: CountFieldProps): ReactNode {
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
        if (WHOLE_QUANTITY.test(event.target.value)) onValue(clamped(Number(event.target.value)));
      }}
      onBlur={() => {
        setTyped(null);
      }}
    />
  );
}

/** A quantity stepper: minus, a typed number, plus; every target 44 px. */
export function QuantityInput({ name, value, disabled, onValue }: QuantityInputProps): ReactNode {
  const { i18n } = useLingui();
  const step = (by: number): void => {
    onValue(clamped(value + by));
  };
  return (
    <div role="group" aria-label={i18n._('order-ops.form-quantity-of', { name })} className="flex items-center gap-1">
      <StepButton
        labelId="order-ops.form-quantity-less"
        symbol="−"
        by={-1}
        disabled={disabled || value <= 1}
        onStep={step}
      />
      <CountField value={value} disabled={disabled} onValue={onValue} />
      <StepButton
        labelId="order-ops.form-quantity-more"
        symbol="+"
        by={1}
        disabled={disabled || value >= MAX_LINE_QUANTITY}
        onStep={step}
      />
    </div>
  );
}
