import { COD_FORM_ID } from '../checkout/constants';

export const holdsFocus = (element: Element | null): boolean => element?.contains(document.activeElement) === true;

export function goToOrderForm(): void {
  const form = document.getElementById(COD_FORM_ID);
  if (form === null) return;
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const target = form.querySelector<HTMLElement>('input, select, textarea') ?? form;
  target.focus({ preventScroll: true });
}
