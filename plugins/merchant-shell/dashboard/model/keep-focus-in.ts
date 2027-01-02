interface Place {
  readonly ownerDocument: { readonly activeElement: unknown; readonly body: unknown };
  readonly focus: () => void;
}

/** Puts the focus on `place` when the focused control has left the page; a focus that stands is left alone. */
export function keepFocusIn(place: Place | null): void {
  if (place !== null && place.ownerDocument.activeElement === place.ownerDocument.body) place.focus();
}
