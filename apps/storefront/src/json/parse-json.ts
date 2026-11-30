/** The parsed value, or `undefined` when `text` is not JSON: a body or stored value we did not write is not ours to trust. */
export function parseJsonOrUndefined(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error: unknown) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}
