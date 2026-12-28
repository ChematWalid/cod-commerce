import { z } from 'zod';

/** A list in a URL's query, comma separated; an API body sends an array. Empty entries are dropped. */
export const commaListOf = <Item extends z.ZodType>(item: Item, max: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' ? value.split(',').filter((part) => part !== '') : value),
    z.array(item).max(max),
  );
