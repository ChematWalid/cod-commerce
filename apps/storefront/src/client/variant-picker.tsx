'use client';

import Image from 'next/image';
import { type ReactNode, useEffect, useState } from 'react';
import type { LineDisplay } from '../cart/line-display';
import { COD_FORM_ID } from '../checkout/constants';
import { addToCart, browserCartStorage } from './cart-store';
import { publishSelection } from './product-selection';
import { Quantity, type QuantityLabels } from './quantity';
import {
  initialSelection,
  type OptionGroupChoice,
  type Selection,
  type VariantChoice,
  variantOf,
  withOption,
} from './variant-selection';

/** The picker's labels in the store's language, written by the server (no catalogue in the browser). */
export interface VariantPickerLabels extends QuantityLabels {
  readonly soldOut: string;
  readonly addToCart: string;
  readonly buyNow: string;
}

/** The product image the picker shows while the selected variant has none of its own. */
export interface PickerImage {
  readonly src: string;
  readonly alt: string;
}

export interface VariantPickerProps {
  readonly groups: readonly OptionGroupChoice[];
  readonly variants: readonly VariantChoice[];
  readonly labels: VariantPickerLabels;
  readonly productImage: PickerImage | null;
  /** The selection to start on; the first variant in stock when not given. */
  readonly initial?: Selection;
  /** What a cart line shows for each variant, by variant id (D3308); a variant without one is added unnamed. */
  readonly lineDisplays?: Readonly<Record<string, LineDisplay>>;
}

/** The edge of the picker image, in CSS pixels; the loader picks the nearest asset preset. */
const PICKER_IMAGE_SIZE = 500;

interface OptionGroupProps {
  readonly group: OptionGroupChoice;
  readonly selected: string | undefined;
  readonly isSoldOut: (optionCode: string) => boolean;
  readonly soldOutLabel: string;
  readonly onSelect: (optionCode: string) => void;
}

function OptionGroup({ group, selected, isSoldOut, soldOutLabel, onSelect }: OptionGroupProps): ReactNode {
  return (
    <fieldset className="option-group">
      <legend>{group.label}</legend>
      {group.options.map((option) => (
        <button
          key={option.code}
          type="button"
          aria-pressed={selected === option.code}
          onClick={() => {
            onSelect(option.code);
          }}
        >
          {option.name}
          {isSoldOut(option.code) ? <span className="option-sold-out"> {soldOutLabel}</span> : null}
        </button>
      ))}
    </fieldset>
  );
}

function VariantImage({ variant, fallback }: { variant: VariantChoice | undefined; fallback: PickerImage | null }) {
  const src = variant?.imageSrc ?? fallback?.src;
  if (src === undefined) return null;
  return (
    <Image
      src={src}
      alt={fallback?.alt ?? ''}
      width={PICKER_IMAGE_SIZE}
      height={PICKER_IMAGE_SIZE}
      sizes="(min-width: 48rem) 40vw, 90vw"
    />
  );
}

function VariantPrice({ variant }: { variant: VariantChoice | undefined }): ReactNode {
  if (variant === undefined) return null;
  return (
    <p className="price price-line">
      <span data-testid="variant-price">{variant.price}</span>
      {variant.oldPrice === null ? null : <s className="old-price">{variant.oldPrice}</s>}
    </p>
  );
}

/** Scrolls to the page's COD form and puts the cursor in its first field; a page without the form is left as is. */
function goToOrderForm(): void {
  const form = document.getElementById(COD_FORM_ID);
  if (form === null) return;
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  form.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true });
}

interface OrderButtonsProps {
  readonly labels: VariantPickerLabels;
  readonly isOrderable: boolean;
  readonly onAdd: () => void;
}

function OrderButtons({ labels, isOrderable, onAdd }: OrderButtonsProps): ReactNode {
  return (
    <>
      <button type="button" className="button" onClick={onAdd} disabled={!isOrderable}>
        {labels.addToCart}
      </button>
      <button type="button" className="button buy-now" onClick={goToOrderForm} disabled={!isOrderable}>
        {labels.buyNow}
      </button>
    </>
  );
}

/**
 * Picks a variant by its options: the price and the image follow the selected option set, from server values only.
 * "Add to cart" keeps the variant id and the quantity in `localStorage`, never a price (ADR 0017); the selection is
 * also published to the page's COD form, which "Order now" scrolls to.
 */
export function VariantPicker(props: VariantPickerProps): ReactNode {
  const { groups, variants, labels, productImage, initial, lineDisplays } = props;
  const [selection, setSelection] = useState<Selection>(initial ?? initialSelection(groups, variants));
  const [quantity, setQuantity] = useState(1);
  const variant = variantOf(variants, selection);
  const variantId = variant?.id;
  useEffect(() => {
    publishSelection(variantId === undefined ? null : { variantId, quantity });
  }, [variantId, quantity]);
  const add = (): void => {
    const storage = browserCartStorage();
    if (variant === undefined || storage === null) return;
    const display = lineDisplays?.[variant.id];
    addToCart(storage, { variantId: variant.id, quantity, ...(display !== undefined && { display }) });
  };
  return (
    <div className="variant-picker" data-variant-id={variant?.id ?? ''}>
      <VariantImage variant={variant} fallback={productImage} />
      <VariantPrice variant={variant} />
      {groups.map((group) => (
        <OptionGroup
          key={group.code}
          group={group}
          selected={selection[group.code]}
          isSoldOut={(code) => variantOf(variants, withOption(selection, group.code, code))?.soldOut === true}
          soldOutLabel={labels.soldOut}
          onSelect={(code) => {
            setSelection(withOption(selection, group.code, code));
          }}
        />
      ))}
      {variant?.soldOut === true ? <p className="sold-out-badge">{labels.soldOut}</p> : null}
      <Quantity value={quantity} onChange={setQuantity} labels={labels} />
      <OrderButtons labels={labels} isOrderable={variant?.orderable === true} onAdd={add} />
    </div>
  );
}
