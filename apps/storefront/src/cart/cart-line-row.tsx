'use client';

import { formatMoney, type StorefrontLocale } from '@cod/shared';
import Image from 'next/image';
import type { ReactNode } from 'react';
import { Quantity, type QuantityLabels } from '../client/quantity';
import { assetUrlOf } from '../images/asset-url';
import type { LineProblemTexts } from '../i18n/line-problem-texts';
import { type CartLineView, lineTitle } from './cart-lines';
import { CART_LINE_IMAGE_SIZE, cartLineInfoId } from './constants';

/** The labels of one cart line, in the store's language. */
export interface CartLineRowLabels extends QuantityLabels {
  readonly remove: string;
  readonly lineProblems: LineProblemTexts;
}

export interface CartLineRowProps {
  readonly locale: StorefrontLocale;
  readonly line: CartLineView;
  /** The quote's currency; no price is shown without one. */
  readonly currency: string | null;
  /** The asset base the server read, for the line's image source. */
  readonly assetBase: string;
  readonly labels: CartLineRowLabels;
  readonly onQuantity: (variantId: string, quantity: number) => void;
  readonly onRemove: (variantId: string) => void;
}

function LinePrice({ locale, line, currency }: Pick<CartLineRowProps, 'locale' | 'line' | 'currency'>): ReactNode {
  if (line.totalPrice === null || currency === null) return null;
  return (
    <span className="cart-line-price" data-testid="cart-line-price">
      {formatMoney(locale, line.totalPrice, currency)}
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
  const id = cartLineInfoId(line.variantId);
  const refused = { id, role: 'group', 'aria-labelledby': id, tabIndex: -1 };
  return (
    <div className="cart-line-info" {...(line.problems.length === 0 ? {} : refused)}>
      <span className="cart-line-name">{lineTitle(line)}</span>
      <LineProblems problems={line.problems} texts={texts} />
    </div>
  );
}

/** One cart line: image, names, quantity stepper, the quote's price for it, and remove. */
export function CartLineRow(props: CartLineRowProps): ReactNode {
  const { line, labels, assetBase, onQuantity, onRemove } = props;
  return (
    <li className="cart-line" data-variant-id={line.variantId}>
      {line.image === null ? null : (
        <Image
          src={assetUrlOf(line.image, assetBase)}
          alt={line.name}
          width={CART_LINE_IMAGE_SIZE}
          height={CART_LINE_IMAGE_SIZE}
          sizes={`${String(CART_LINE_IMAGE_SIZE)}px`}
        />
      )}
      <LineInfo line={line} texts={labels.lineProblems} />
      <div className="cart-line-actions">
        <Quantity
          value={line.quantity}
          labels={labels}
          onChange={(quantity) => {
            onQuantity(line.variantId, quantity);
          }}
        />
        <LinePrice {...props} />
        <button
          type="button"
          className="button button-secondary cart-line-remove"
          onClick={() => {
            onRemove(line.variantId);
          }}
        >
          {labels.remove}
        </button>
      </div>
    </li>
  );
}
