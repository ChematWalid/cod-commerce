import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import {
  canTake,
  isAsked,
  isolateLtr,
  isolateName,
  type PackedUnits,
  unitsPicked,
  withChoice,
  withOneFewer,
  withOneMore,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { choiceNameOf, type StaffChoice, type StaffPositionState } from '../model/pack-choice';

interface PositionProps {
  readonly state: StaffPositionState;
  readonly onUnits: (units: readonly PackedUnits[]) => void;
}

interface ChoiceProps extends PositionProps {
  readonly choice: StaffChoice;
}

function SoldOutNote({ choice }: Pick<ChoiceProps, 'choice'>): ReactNode {
  const { i18n } = useLingui();
  if (!choice.soldOut) return null;
  return <span className="text-xs font-normal opacity-80">{i18n._('order-ops.pack-sold-out')}</span>;
}

function ChoiceButton({ state, choice, onUnits }: ChoiceProps): ReactNode {
  const units = unitsPicked(state, choice.variantId);
  const isPicked = units > 0;
  const isTakeable = canTake(state, choice);
  return (
    <Button
      type="button"
      variant={isPicked ? 'default' : 'outline'}
      className="h-auto min-h-11 max-w-full whitespace-normal"
      aria-pressed={isPicked}
      aria-disabled={!isTakeable && !isPicked ? true : undefined}
      onClick={() => {
        if (isTakeable) onUnits(withChoice(state, choice.variantId));
      }}
    >
      <bdi className="[overflow-wrap:anywhere]">{choiceNameOf(state.position, choice)}</bdi>
      {isPicked && state.position.quantity > 1 && <LtrRun>×{units}</LtrRun>}
      <SoldOutNote choice={choice} />
    </Button>
  );
}

interface StepProps {
  readonly symbol: string;
  readonly name: string;
  readonly isOff: boolean;
  readonly onStep: () => void;
}

function Step({ symbol, name, isOff, onStep }: StepProps): ReactNode {
  return (
    <Button
      type="button"
      variant="outline"
      className="size-11 shrink-0 p-0 aria-disabled:opacity-50"
      aria-label={name}
      aria-disabled={isOff ? true : undefined}
      onClick={() => {
        if (!isOff) onStep();
      }}
    >
      <span aria-hidden>{symbol}</span>
    </Button>
  );
}

function SplitChoice(props: ChoiceProps): ReactNode {
  const { state, choice, onUnits } = props;
  const { i18n } = useLingui();
  const { variantId } = choice;
  const name = { choice: isolateName(choiceNameOf(state.position, choice)) };
  return (
    <div className="flex max-w-full items-center gap-1">
      <Step
        symbol="−"
        name={i18n._('order-ops.pack-one-fewer', name)}
        isOff={unitsPicked(state, variantId) === 0}
        onStep={() => {
          onUnits(withOneFewer(state, variantId));
        }}
      />
      <ChoiceButton {...props} />
      <Step
        symbol="+"
        name={i18n._('order-ops.pack-one-more', name)}
        isOff={!canTake(state, choice)}
        onStep={() => {
          onUnits(withOneMore(state, variantId));
        }}
      />
    </div>
  );
}

function PositionGroup(props: PositionProps & { readonly children: ReactNode }): ReactNode {
  const { state, children } = props;
  const { i18n } = useLingui();
  const progressId = useId();
  const total = state.position.quantity;
  return (
    <fieldset className="grid min-w-0 gap-2 rounded-lg border p-3" aria-describedby={progressId}>
      <legend className="px-1 text-sm font-medium [overflow-wrap:anywhere]">
        {i18n._('order-ops.pack-units', {
          units: isolateLtr(total),
          product: isolateName(state.position.productName),
        })}
      </legend>
      <div className="flex flex-wrap gap-2">{children}</div>
      <p id={progressId} role="status" className="text-muted-foreground text-xs">
        {i18n._('order-ops.pack-chosen', { chosen: isolateLtr(total - state.open), total: isolateLtr(total) })}
      </p>
    </fieldset>
  );
}

function PackedAsItIs({ state }: Pick<PositionProps, 'state'>): ReactNode {
  const { i18n } = useLingui();
  const { quantity, productName, choices } = state.position;
  return (
    <div className="rounded-lg border p-3 text-sm">
      <p className="font-medium [overflow-wrap:anywhere]">
        {i18n._('order-ops.pack-units', { units: isolateLtr(quantity), product: isolateName(productName) })}
      </p>
      {choices.map((choice) => (
        <p key={choice.variantId} className="text-muted-foreground flex flex-wrap gap-x-2">
          {choice.label !== '' && <bdi>{choice.label}</bdi>}
          <SoldOutNote choice={choice} />
        </p>
      ))}
    </div>
  );
}

export function PackPositionFields(props: PositionProps): ReactNode {
  const { state } = props;
  if (!isAsked(state.position)) return <PackedAsItIs state={state} />;
  const Choice = state.position.quantity === 1 ? ChoiceButton : SplitChoice;
  return (
    <PositionGroup {...props}>
      {state.position.choices.map((choice) => (
        <Choice key={choice.variantId} {...props} choice={choice} />
      ))}
    </PositionGroup>
  );
}
