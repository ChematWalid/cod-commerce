'use client';

import { asksToChooseAgain, formatMessage, type StorefrontLocale } from '@cod/shared';
import type { ReactNode } from 'react';
import { cartLineViews, isToChooseAgain, lineTitle } from '../cart/cart-lines';
import { browserCartStorage, choosePackAgain } from '../client/cart-store';
import { goPastChosenPack, goToPackChoice } from '../client/order-form-focus';
import { PackRechoice } from '../client/pack-rechoice';
import type { ChosenPack } from '../client/pack-selection';
import type { LineProblemTexts } from '../i18n/line-problem-texts';
import type { Order } from './use-order';

export interface PackNoticeProps {
  readonly locale: StorefrontLocale;
  readonly assetBase: string;
  readonly texts: LineProblemTexts;
  readonly lineFallback: string;
  readonly order: Order;
}

export function PickedPackNotice({ locale, texts, order }: PackNoticeProps): ReactNode {
  const refusal = order.quotes.selected.quote?.lineProblems.find(({ reason }) => asksToChooseAgain(reason));
  return (
    <p className="checkout-notice" role="status">
      {texts[refusal?.reason ?? 'choice-needed']}
      <button
        type="button"
        className="checkout-retry"
        onClick={() => {
          goToPackChoice();
        }}
      >
        {formatMessage(locale, 'pack.choose')}
      </button>
    </p>
  );
}

export function RefusedPacks({ locale, assetBase, texts, lineFallback, order }: PackNoticeProps): ReactNode {
  const refused = cartLineViews(order.lines, order.quotes.selected, lineFallback).filter(isToChooseAgain);
  const chooseAgain = (lineKey: string, chosen: ChosenPack, picker: Element | null): void => {
    const storage = browserCartStorage();
    if (storage === null) return;
    goPastChosenPack(picker);
    choosePackAgain(storage, lineKey, chosen);
  };
  return refused.map((line) => (
    <div key={line.key} className="refused-pack">
      <strong>{lineTitle(line)}</strong>
      <div role="alert">
        {line.problems.map((reason) => (
          <p key={reason} className="checkout-notice">
            {texts[reason]}
          </p>
        ))}
      </div>
      <PackRechoice
        locale={locale}
        assetBase={assetBase}
        variantId={line.variantId}
        onChosen={(chosen, picker) => {
          chooseAgain(line.key, chosen, picker);
        }}
      />
    </div>
  ));
}
