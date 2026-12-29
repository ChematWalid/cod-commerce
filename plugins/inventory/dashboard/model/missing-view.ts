import type { MissingUnitsView } from '@cod/shared';

const DAY_MS = 86_400_000;

export const daysSince = (since: string, now: number = Date.now()): number =>
  Math.max(0, Math.floor((now - Date.parse(since)) / DAY_MS));

export const showsValues = (items: readonly MissingUnitsView[]): boolean =>
  items.some(({ value }) => value !== undefined);
