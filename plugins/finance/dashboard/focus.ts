import { PAGE_ELEMENT_ID } from './constants';

export function keepFocusOnPage(): void {
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) document.getElementById(PAGE_ELEMENT_ID)?.focus();
  });
}
