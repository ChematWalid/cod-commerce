'use client';

import { formatMessage, formatMoney, type StorefrontLocale } from '@cod/shared';
import Image from 'next/image';
import type { ReactNode } from 'react';
import { PackRechoice } from '../client/pack-rechoice';
import type { ChosenPack } from '../client/pack-selection';
import { Quantity, type QuantityLabels } from '../client/quantity';
import { assetUrlOf } from '../images/asset-url';
import type { LineProblemTexts } from '../i18n/line-problem-texts';
import { type CartLineView, isToChooseAgain, lineTitle } from './cart-lines';
import { CART_LINE_IMAGE_SIZE, cartLineInfoId } from './constants';
import { PackedList } from './packed-list';

export interface CartLineRowLabels extends QuantityLabels {
  readonly remove: string;
  readonly lineProblems: LineProblemTexts;
}

export interface CartLineRowProps {
  readonly locale: StorefrontLocale;
  readonly line: CartLineView;
  readonly currency: string | null;
  readonly assetBase: string;
  readonly labels: CartLineRowLabels;
  readonly onQuantity: (lineKey: string, quantity: number) => void;
  readonly onRemove: (lineKey: string) => void;
  readonly onChooseAgain: (line: CartLineView, chosen: ChosenPack) => void;
}

function LinePrice({ locale, line, currency }: Pick<CartLineRowProps, 'locale' | 'line' | 'currency'>): ReactNode {
  const amount = line.totalPrice ?? line.eachPrice;
  if (amount === null || currency === null) return null;
  const price = formatMoney(locale, amount, currency);
  return (
    <span className="cart-line-price" data-testid="cart-line-price">
      {line.totalPrice === null ? formatMessage(locale, 'cart.eachPrice', { price }) : price}
    </span>
  );
}

interface LineProblemsProps {
  readonly problems: CartLineView['problems'];
  readonly texts: LineProblemTexts;
}

function LineProblems({ problems, texts }: LineProblemsProps): ReactNode {
  return problems.map((reason) => (
    <p key={reason} className="checkout-notice" role="status">
      {texts[reason]}
    </p>
  ));
}

function LineInfo({ line, texts }: { readonly line: CartLineView; readonly texts: LineProblemTexts }): ReactNode {
  const id = cartLineInfoId(line.key);
  const group = { id, role: 'group', 'aria-labelledby': id, tabIndex: -1 };
  const isGroup = line.problems.length > 0 || line.packed.length > 0;
  return (
    <div className="cart-line-info" {...(isGroup ? group : {})}>
      <span className="cart-line-name">{lineTitle(line)}</span>
      <PackedList packed={line.packed} />
      <LineProblems problems={line.problems} texts={texts} />
    </div>
  );
}

function LineImage({ line, assetBase }: Pick<CartLineRowProps, 'line' | 'assetBase'>): ReactNode {
  if (line.image === null) return null;
  return (
    <Image
      src={assetUrlOf(line.image, assetBase)}
      alt={line.name}
      width={CART_LINE_IMAGE_SIZE}
      height={CART_LINE_IMAGE_SIZE}
      sizes={`${String(CART_LINE_IMAGE_SIZE)}px`}
    />
  );
}

function LineActions(props: CartLineRowProps): ReactNode {
  const { line, labels, onQuantity, onRemove } = props;
  return (
    <div className="cart-line-actions">
      <Quantity
        value={line.quantity}
        labels={labels}
        onChange={(quantity) => {
          onQuantity(line.key, quantity);
        }}
      />
      <LinePrice {...props} />
      <button
        type="button"
        className="button button-secondary cart-line-remove"
        onClick={() => {
          onRemove(line.key);
        }}
      >
        {labels.remove}
      </button>
    </div>
  );
}

export function CartLineRow(props: CartLineRowProps): ReactNode {
  const { locale, line, labels, assetBase, onChooseAgain } = props;
  const asksAgain = isToChooseAgain(line);
  return (
    <li className={asksAgain ? 'cart-line is-to-choose' : 'cart-line'} data-variant-id={line.variantId}>
      <LineImage line={line} assetBase={assetBase} />
      <LineInfo line={line} texts={labels.lineProblems} />
      {asksAgain ? (
        <PackRechoice
          locale={locale}
          assetBase={assetBase}
          variantId={line.variantId}
          packName={lineTitle(line)}
          onChosen={(chosen) => {
            onChooseAgain(line, chosen);
          }}
        />
      ) : null}
      <LineActions {...props} />
    </li>
  );
}
