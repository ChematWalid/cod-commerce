/**
 * Text in a Unicode first-strong isolate (FSI … PDI): a Latin store or product name inside an Arabic sentence, or the
 * reverse, keeps its own order and never pulls the punctuation around it to the wrong side.
 */
export function isolated(text: string): string {
  return `\u2068${text}\u2069`;
}
