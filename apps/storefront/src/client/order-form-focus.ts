import { cartLineInfoId } from '../cart/constants';
import { COD_FORM_ID } from '../checkout/constants';

export const holdsFocus = (element: Element | null): boolean => element?.contains(document.activeElement) === true;

const wantsLessMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function bringIntoView(element: HTMLElement, focused: HTMLElement): void {
  element.scrollIntoView({ behavior: wantsLessMotion() ? 'instant' : 'smooth', block: 'start' });
  focused.focus({ preventScroll: true });
}

export function goToOrderForm(): void {
  const form = document.getElementById(COD_FORM_ID);
  if (form === null) return;
  bringIntoView(form, form.querySelector<HTMLElement>('input, select, textarea') ?? form);
}

export function goToCartLine(lineKey: string): void {
  const line = document.getElementById(cartLineInfoId(lineKey));
  if (line !== null) bringIntoView(line, line);
}

const PACK_PLACES = ['[data-pack-open]', '[data-choose-again]', '[data-pack]'];

export function goToPackChoice(within: ParentNode = document): void {
  const place = PACK_PLACES.map((selector) => within.querySelector<HTMLElement>(selector)).find(
    (found) => found !== null,
  );
  if (place) bringIntoView(place, place.querySelector<HTMLElement>('button[aria-pressed]') ?? place);
}

export function goPastChosenPack(chosen: Element | null): void {
  const refused = [...document.querySelectorAll<HTMLElement>('[data-choose-again]')];
  const next = refused.find((pack) => pack !== chosen);
  const confirm = document.querySelector<HTMLElement>(`#${COD_FORM_ID} button[type="submit"]`);
  const target = next ?? confirm;
  if (target !== null) bringIntoView(target, target);
}
