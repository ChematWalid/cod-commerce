import { cartLineInfoId } from '../cart/constants';
import { COD_FORM_ID } from '../checkout/constants';

export const holdsFocus = (element: Element | null): boolean => element?.contains(document.activeElement) === true;

function bringIntoView(element: HTMLElement, focused: HTMLElement): void {
  element.scrollIntoView({ behavior: 'smooth', block: 'start' });
  focused.focus({ preventScroll: true });
}

export function goToOrderForm(): void {
  const form = document.getElementById(COD_FORM_ID);
  if (form === null) return;
  bringIntoView(form, form.querySelector<HTMLElement>('input, select, textarea') ?? form);
}

export function goToCartLine(variantId: string): void {
  const line = document.getElementById(cartLineInfoId(variantId));
  if (line !== null) bringIntoView(line, line);
}
