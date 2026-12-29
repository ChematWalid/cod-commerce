'use client';

import {
  canTake,
  formatMessage,
  isAsked,
  stillOpen,
  type StorefrontLocale,
  unitsPicked,
  withChoice,
  withOneFewer,
  withOneMore,
} from '@cod/shared';
import Image from 'next/image';
import { type ReactNode, useId } from 'react';
import { isolated } from '../i18n/bidi';
import { assetUrlOf } from '../images/asset-url';
import type { ShopChoice, ShopPosition, ShopPositionState } from './pack-selection';
import type { PackPicking } from './use-pack-picks';

const CHOICE_IMAGE_SIZE = 32;

interface PackView {
  readonly locale: StorefrontLocale;
  readonly assetBase: string;
}

interface PositionProps extends PackView, Pick<PackPicking, 'pick'> {
  readonly state: ShopPositionState;
}

interface ChoiceProps extends PositionProps {
  readonly choice: ShopChoice;
}

const unitsText = (locale: StorefrontLocale, { position }: ShopPositionState): string =>
  formatMessage(locale, 'pack.units', { units: position.quantity, product: isolated(position.productName) });

const choiceName = ({ state, choice }: Pick<ChoiceProps, 'state' | 'choice'>): string =>
  choice.label === '' ? state.position.productName : choice.label;

function ChoiceImage({ choice, assetBase }: Pick<ChoiceProps, 'choice' | 'assetBase'>): ReactNode {
  if (choice.imagePath === null) return null;
  return (
    <Image
      src={assetUrlOf(choice.imagePath, assetBase)}
      alt=""
      width={CHOICE_IMAGE_SIZE}
      height={CHOICE_IMAGE_SIZE}
      sizes={`${String(CHOICE_IMAGE_SIZE)}px`}
    />
  );
}

function SoldOutMark({ choice, locale }: Pick<ChoiceProps, 'choice' | 'locale'>): ReactNode {
  if (choice.orderable && !choice.soldOut) return null;
  return <span className="option-sold-out"> {formatMessage(locale, 'product.soldOut')}</span>;
}

function ChoiceButton(props: ChoiceProps): ReactNode {
  const { state, choice, pick } = props;
  const units = unitsPicked(state, choice.variantId);
  const isPicked = units > 0;
  const isTakeable = canTake(state, choice);
  return (
    <button
      type="button"
      className="pack-choice"
      aria-pressed={isPicked}
      aria-disabled={!isTakeable && !isPicked ? true : undefined}
      onClick={() => {
        if (isTakeable) pick(state.position.position, withChoice(state, choice.variantId));
      }}
    >
      <ChoiceImage {...props} />
      {choiceName(props)}
      {isPicked && state.position.quantity > 1 ? <span className="pack-units"> ×{units}</span> : null}
      <SoldOutMark {...props} />
    </button>
  );
}

interface StepProps {
  readonly sign: '−' | '+';
  readonly name: string;
  readonly isOff: boolean;
  readonly onStep: () => void;
}

function Step({ sign, name, isOff, onStep }: StepProps): ReactNode {
  return (
    <button
      type="button"
      className="pack-step"
      aria-label={name}
      aria-disabled={isOff || undefined}
      onClick={() => {
        if (!isOff) onStep();
      }}
    >
      {sign}
    </button>
  );
}

function SplitChoice(props: ChoiceProps): ReactNode {
  const { locale, state, choice, pick } = props;
  const { variantId } = choice;
  const name = { choice: isolated(choiceName(props)) };
  return (
    <div className="pack-split">
      <Step
        sign="−"
        name={formatMessage(locale, 'pack.oneFewer', name)}
        isOff={unitsPicked(state, variantId) === 0}
        onStep={() => {
          pick(state.position.position, withOneFewer(state, variantId));
        }}
      />
      <ChoiceButton {...props} />
      <Step
        sign="+"
        name={formatMessage(locale, 'pack.oneMore', name)}
        isOff={!canTake(state, choice)}
        onStep={() => {
          pick(state.position.position, withOneMore(state, variantId));
        }}
      />
    </div>
  );
}

function progressText(locale: StorefrontLocale, { position, open }: ShopPositionState): string {
  const total = position.quantity;
  if (open === 0) return formatMessage(locale, 'pack.allChosen', { total });
  const chosen = total - open;
  return formatMessage(locale, 'pack.chosen', { chosen, total, count: chosen });
}

function OneUnit(props: PositionProps): ReactNode {
  const { locale, state } = props;
  const { position, open } = state;
  return (
    <fieldset className="option-group pack-position" data-pack-open={open > 0 ? '' : undefined}>
      <legend>{formatMessage(locale, 'product.selectOption', { option: isolated(position.productName) })}</legend>
      {position.choices.map((choice) => (
        <ChoiceButton key={choice.variantId} {...props} choice={choice} />
      ))}
    </fieldset>
  );
}

function SeveralUnits(props: PositionProps): ReactNode {
  const { locale, state } = props;
  const progressId = useId();
  return (
    <fieldset
      className="option-group pack-position"
      aria-describedby={progressId}
      data-pack-open={state.open > 0 ? '' : undefined}
    >
      <legend>{unitsText(locale, state)}</legend>
      {state.position.choices.map((choice) => (
        <SplitChoice key={choice.variantId} {...props} choice={choice} />
      ))}
      <p id={progressId} className="pack-progress" role="status">
        {progressText(locale, state)}
      </p>
    </fieldset>
  );
}

function PinnedPosition({ locale, assetBase, state }: PositionProps): ReactNode {
  return (
    <p className="pack-pinned">
      {unitsText(locale, state)}
      {state.position.choices.map((choice) => (
        <span key={choice.variantId} className="pack-pinned-choice">
          <ChoiceImage choice={choice} assetBase={assetBase} />
          {choice.label === '' ? null : isolated(choice.label)}
          <SoldOutMark choice={choice} locale={locale} />
        </span>
      ))}
    </p>
  );
}

function positionViewOf(position: ShopPosition): (props: PositionProps) => ReactNode {
  if (!isAsked(position)) return PinnedPosition;
  return position.quantity === 1 ? OneUnit : SeveralUnits;
}

export function PackPicker({ states, ...view }: PackView & PackPicking): ReactNode {
  return states.map((state) => {
    const Position = positionViewOf(state.position);
    return <Position key={state.position.position} state={state} {...view} />;
  });
}

interface StillToChooseProps {
  readonly id: string;
  readonly locale: StorefrontLocale;
  readonly states: readonly ShopPositionState[];
}

export function StillToChoose({ id, locale, states }: StillToChooseProps): ReactNode {
  const names = stillOpen(states).map(({ position }) => isolated(position.productName));
  if (names.length === 0) return null;
  const products = new Intl.ListFormat(locale, { type: 'conjunction' }).format(names);
  return (
    <p id={id} className="pack-missing">
      {formatMessage(locale, 'pack.stillToChoose', { products })}
    </p>
  );
}
