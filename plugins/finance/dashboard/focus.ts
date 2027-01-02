import { keepFocusIn } from '@cod/plugin-merchant-shell/shell-api';
import { PAGE_ELEMENT_ID } from './constants';

export function keepFocusOnPage(): void {
  requestAnimationFrame(() => {
    keepFocusIn(document.getElementById(PAGE_ELEMENT_ID));
  });
}
