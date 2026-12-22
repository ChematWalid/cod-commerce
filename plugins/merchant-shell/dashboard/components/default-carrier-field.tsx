import { useLingui } from '@lingui/react';
import { Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { STORE_CARRIER_TEST_ID } from '../constants';
import { type CarrierFieldView, carrierChoicesOf, carrierIdOf, NO_CARRIER } from '../model/default-carrier';

interface DefaultCarrierFieldProps {
  readonly value: string | null;
  readonly view: CarrierFieldView;
  /** Shows the value without letting it change, for someone without `store.settings.edit`. */
  readonly disabled: boolean;
  readonly onChange: (carrierId: string | null) => void;
}

// A company name keeps its own reading order on an Arabic screen (D5121).
const OWN_DIRECTION = { unicodeBidi: 'plaintext' } as const;

/** The select itself; disabled, with the reason as its text, while there is no list to choose from. */
function CarrierSelect({
  id,
  hintId,
  value,
  view,
  disabled,
  onChange,
}: DefaultCarrierFieldProps & { readonly id: string; readonly hintId: string }): ReactNode {
  const { i18n } = useLingui();
  const none = i18n._('shell.settings.store.carrier-none');
  const choices = view.kind === 'choose' ? carrierChoicesOf(view.options, none) : [];
  const waiting =
    view.kind === 'failed' ? 'shell.settings.store.carrier-failed' : 'shell.settings.store.carrier-loading';
  const shown = view.kind === 'choose' ? choices.find((choice) => choice.value === (value ?? NO_CARRIER))?.label : null;
  return (
    <Select
      value={value ?? NO_CARRIER}
      disabled={disabled || view.kind !== 'choose'}
      onValueChange={(next) => {
        if (next !== null) onChange(carrierIdOf(next));
      }}
    >
      <SelectTrigger id={id} data-testid={STORE_CARRIER_TEST_ID} className="w-full" aria-describedby={hintId}>
        <SelectValue>
          <bdi style={OWN_DIRECTION}>{view.kind === 'choose' ? (shown ?? none) : i18n._(waiting)}</bdi>
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {choices.map((choice) => (
          <SelectItem key={choice.value} value={choice.value}>
            <bdi style={OWN_DIRECTION}>{choice.label}</bdi>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The carrier a new order of the store starts with (issue 207). Hidden from who may not see carriers. */
export function DefaultCarrierField(props: DefaultCarrierFieldProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  if (props.view.kind === 'hidden') return null;
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{i18n._('shell.settings.store.carrier')}</Label>
      <CarrierSelect {...props} id={id} hintId={`${id}-hint`} />
      <p id={`${id}-hint`} className="text-muted-foreground text-xs">
        {i18n._('shell.settings.store.carrier-hint')}
      </p>
    </div>
  );
}
