'use client';

import { formatMessage, type StorefrontLocale } from '@cod/shared';
import { type ReactNode, useId, useRef } from 'react';
import { goToPackChoice } from './order-form-focus';
import { PackLoadFailed } from './pack-load-failed';
import { PackPicker, StillToChoose } from './pack-picker';
import { type ChosenPack, chosenPackOf } from './pack-selection';
import { usePackLoad } from './pack-store';
import { type PackPicking, usePackPicks } from './use-pack-picks';

export interface PackRechoiceProps {
  readonly locale: StorefrontLocale;
  readonly assetBase: string;
  readonly variantId: string;
  readonly packName: string;
  readonly onChosen: (chosen: ChosenPack, picker: Element | null) => void;
}

function PackChooser({
  locale,
  assetBase,
  packName,
  onChosen,
  states,
  pick,
}: PackRechoiceProps & PackPicking): ReactNode {
  const missingId = useId();
  const box = useRef<HTMLDivElement>(null);
  const chosen = chosenPackOf(states);
  const confirm = (): void => {
    if (chosen === null) goToPackChoice(box.current ?? document);
    else onChosen(chosen, box.current);
  };
  return (
    <div
      ref={box}
      className="pack pack-again"
      role="group"
      aria-label={formatMessage(locale, 'pack.contentsOf', { pack: packName })}
      tabIndex={-1}
      data-choose-again
    >
      <PackPicker locale={locale} assetBase={assetBase} states={states} pick={pick} />
      <StillToChoose id={missingId} locale={locale} states={states} />
      <button
        type="button"
        className="button button-secondary"
        aria-disabled={chosen === null || undefined}
        aria-describedby={chosen === null ? missingId : undefined}
        onClick={confirm}
      >
        {formatMessage(locale, 'pack.useChoice')}
      </button>
    </div>
  );
}

export function PackRechoice(props: PackRechoiceProps): ReactNode {
  const { locale, variantId } = props;
  const load = usePackLoad(variantId);
  const picking = usePackPicks(load?.pack ?? null);
  if (load?.status === 'failed') return <PackLoadFailed locale={locale} variantId={variantId} />;
  if (load?.pack === undefined) {
    return (
      <p role="status" aria-busy>
        {formatMessage(locale, 'pack.loading')}
      </p>
    );
  }
  if (picking.states.length === 0) {
    return <p role="status">{formatMessage(locale, 'checkout.lineProblem.not-available')}</p>;
  }
  return <PackChooser {...props} {...picking} />;
}
