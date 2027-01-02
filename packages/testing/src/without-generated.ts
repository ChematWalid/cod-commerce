const GENERATED = [
  /[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}/giu,
  /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?/gu,
  /\d{15,}/gu,
];

/** `text` without its generated ids and times, whose digits can spell a forbidden value by chance. */
export const withoutGenerated = (text: string): string =>
  GENERATED.reduce((left, pattern) => left.replace(pattern, '#'), text);
