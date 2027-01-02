interface Span {
  readonly left: number;
  readonly right: number;
}

export function scrollToShow(part: Span, row: Span): number {
  if (part.left < row.left) return part.left - row.left;
  return Math.max(0, part.right - row.right);
}
