'use client';

import { stillOpen, type StorefrontLocale } from '@cod/shared';
import Image from 'next/image';
import { type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useState } from 'react';
import type { LineDisplay } from '../cart/line-display';
import { addToCart, browserCartStorage, type CartLine } from './cart-store';
import { goToOrderForm, goToPackChoice } from './order-form-focus';
import { StillToChoose } from './pack-picker';
import { PackSection } from './pack-section';
import { chosenPackOf } from './pack-selection';
import { forgetPacks, usePackLoad } from './pack-store';
import { publishSelection } from './product-selection';
import { Quantity, type QuantityLabels } from './quantity';
import { usePackPicks } from './use-pack-picks';
import {
  initialSelection,
  type OptionGroupChoice,
  type Selection,
  type VariantChoice,
  variantOf,
  withOption,
} from './variant-selection';

export interface VariantPickerLabels extends QuantityLabels {
  readonly soldOut: string;
  readonly addToCart: string;
  readonly buyNow: string;
}

export interface PickerImage {
  readonly src: string;
  readonly alt: string;
}

export interface VariantPickerProps {
  readonly locale: StorefrontLocale;
  readonly assetBase: string;
  readonly groups: readonly OptionGroupChoice[];
  readonly variants: readonly VariantChoice[];
  readonly labels: VariantPickerLabels;
  readonly productImage: PickerImage | null;
  readonly initial?: Selection;
  readonly lineDisplays?: Readonly<Record<string, LineDisplay>>;
}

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

interface OptionGroupsProps {
  readonly groups: readonly OptionGroupChoice[];
  readonly variants: readonly VariantChoice[];
  readonly selection: Selection;
  readonly soldOutLabel: string;
  readonly onSelect: (selection: Selection) => void;
}

function OptionGroups({ groups, variants, selection, soldOutLabel, onSelect }: OptionGroupsProps): ReactNode {
  return groups.map((group) => (
    <OptionGroup
      key={group.code}
      group={group}
      selected={selection[group.code]}
      isSoldOut={(code) => variantOf(variants, withOption(selection, group.code, code))?.soldOut === true}
      soldOutLabel={soldOutLabel}
      onSelect={(code) => {
        onSelect(withOption(selection, group.code, code));
      }}
    />
  ));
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

function SoldOutBadge({ variant, label }: { variant: VariantChoice | undefined; label: string }): ReactNode {
  return variant?.soldOut === true ? <p className="sold-out-badge">{label}</p> : null;
}

interface OrderButtonsProps {
  readonly labels: VariantPickerLabels;
  readonly isOrderable: boolean;
  readonly waitsFor: string | undefined;
  readonly onAdd: () => void;
}

function OrderButtons({ labels, isOrderable, waitsFor, onAdd }: OrderButtonsProps): ReactNode {
  const isWaiting = waitsFor !== undefined;
  const state = { disabled: !isOrderable, 'aria-disabled': isWaiting || undefined, 'aria-describedby': waitsFor };
  const askFirst = (): void => {
    goToPackChoice();
  };
  return (
    <>
      <button type="button" className="button" onClick={isWaiting ? askFirst : onAdd} {...state}>
        {labels.addToCart}
      </button>
      <button type="button" className="button buy-now" onClick={isWaiting ? askFirst : goToOrderForm} {...state}>
        {labels.buyNow}
      </button>
    </>
  );
}

function usePagePacks(variants: readonly VariantChoice[]): void {
  useLayoutEffect(() => {
    forgetPacks(variants.map(({ id }) => id));
  }, [variants]);
}

function usePagePack(variant: VariantChoice | undefined) {
  const load = usePackLoad(variant?.id);
  return { load, isReadAgain: load?.pack !== undefined, pack: load?.pack ?? variant?.pack ?? null };
}

function usePack(variant: VariantChoice | undefined) {
  const { load, isReadAgain, pack } = usePagePack(variant);
  const picking = usePackPicks(pack);
  const isPack = pack !== null;
  const canBePacked = picking.states.length > 0;
  const isChoiceNeeded = stillOpen(picking.states).length > 0;
  const isOrderable = variant?.orderable === true && (!isPack || canBePacked);
  return {
    ...picking,
    load,
    isPack,
    isOrderable,
    isPackChanged: isReadAgain && canBePacked,
    isChoiceNeeded,
    isAsking: isOrderable && isChoiceNeeded,
  };
}

type PackOfVariant = ReturnType<typeof usePack>;

function useOrderLine(
  variantId: string | undefined,
  quantity: number,
  display: LineDisplay | undefined,
  { states, isChoiceNeeded, isPackChanged }: PackOfVariant,
): CartLine | null {
  const line = useMemo(
    (): CartLine | null =>
      variantId === undefined
        ? null
        : { variantId, quantity, ...chosenPackOf(states), ...(display !== undefined && { display }) },
    [variantId, quantity, states, display],
  );
  useEffect(() => {
    publishSelection(line === null ? null : { ...line, isChoiceNeeded, isPackChanged });
  }, [line, isChoiceNeeded, isPackChanged]);
  return line;
}

export function VariantPicker(props: VariantPickerProps): ReactNode {
  const { locale, assetBase, groups, variants, labels, productImage, initial, lineDisplays } = props;
  const [selection, setSelection] = useState<Selection>(initial ?? initialSelection(groups, variants));
  const [quantity, setQuantity] = useState(1);
  const missingId = useId();
  const variant = variantOf(variants, selection);
  usePagePacks(variants);
  const pack = usePack(variant);
  const line = useOrderLine(variant?.id, quantity, variant && lineDisplays?.[variant.id], pack);
  const add = (): void => {
    const storage = browserCartStorage();
    if (line !== null && storage !== null) addToCart(storage, line);
  };
  return (
    <div className="variant-picker" data-variant-id={variant?.id ?? ''}>
      <VariantImage variant={variant} fallback={productImage} />
      <VariantPrice variant={variant} />
      <OptionGroups
        groups={groups}
        variants={variants}
        selection={selection}
        soldOutLabel={labels.soldOut}
        onSelect={setSelection}
      />
      <SoldOutBadge variant={variant} label={labels.soldOut} />
      <PackSection locale={locale} assetBase={assetBase} variantId={variant?.id} {...pack} />
      <Quantity value={quantity} onChange={setQuantity} labels={labels} />
      {pack.isAsking ? <StillToChoose id={missingId} locale={locale} states={pack.states} /> : null}
      <OrderButtons
        labels={labels}
        isOrderable={pack.isOrderable}
        waitsFor={pack.isAsking ? missingId : undefined}
        onAdd={add}
      />
    </div>
  );
}
