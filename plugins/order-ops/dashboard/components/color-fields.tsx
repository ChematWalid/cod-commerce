import { STATUS_COLORS, type StatusColor } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { RadioGroup, RadioGroupItem } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { COLOR_LABEL_IDS, COLOR_SWATCH_CLASSES, statusColorOf } from '../model/colors';

/** The colour dot; decorative, since its name is always written beside it. */
function Swatch({ color }: { readonly color: StatusColor }): ReactNode {
  return (
    <span aria-hidden className={`${COLOR_SWATCH_CLASSES[color]} border-border size-3 shrink-0 rounded-full border`} />
  );
}

/** A row's colour: its swatch and its name, so colour is never the only signal. */
export function ColorName({ value }: { readonly value: string }): ReactNode {
  const { i18n } = useLingui();
  const color = statusColorOf(value);
  return (
    <span className="inline-flex items-center gap-1.5">
      <Swatch color={color} />
      {i18n._(COLOR_LABEL_IDS[color])}
    </span>
  );
}

interface ColorPickerProps {
  readonly value: StatusColor;
  readonly disabled: boolean;
  readonly onChange: (color: StatusColor) => void;
}

/** The nine colour names as one radio group, each a 44 px row with its swatch and name. */
export function ColorPicker({ value, disabled, onChange }: ColorPickerProps): ReactNode {
  const { i18n } = useLingui();
  const legendId = useId();
  return (
    <div className="grid gap-1.5">
      <span id={legendId} className="text-sm font-medium">
        {i18n._('order-ops.field-color')}
      </span>
      <RadioGroup
        aria-labelledby={legendId}
        value={value}
        disabled={disabled}
        className="grid grid-cols-2 gap-1 sm:grid-cols-3"
        onValueChange={(next) => {
          onChange(statusColorOf(String(next)));
        }}
      >
        {STATUS_COLORS.map((color) => (
          <label
            key={color}
            className="hover:bg-muted flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2 text-sm transition-colors"
          >
            <RadioGroupItem value={color} />
            <Swatch color={color} />
            {i18n._(COLOR_LABEL_IDS[color])}
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}
