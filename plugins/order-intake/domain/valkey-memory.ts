import { VISITOR_SHED_MEMORY_RATIO } from './visitor-constants';

/*
 * Reading Valkey's memory from its `INFO memory` reply (#356), for the guard that sheds visitor writes first.
 */

const fieldOf = (info: string, name: string): number | null => {
  const match = new RegExp(`^${name}:(\\d+)\\s*$`, 'm').exec(info);
  return match?.[1] === undefined ? null : Number(match[1]);
};

/**
 * `used_memory / maxmemory` from an `INFO memory` reply, or `null` when `maxmemory` is 0 (unlimited) or a field is
 * missing: there is no ratio to guard then.
 */
export function memoryRatioOf(info: string): number | null {
  const used = fieldOf(info, 'used_memory');
  const max = fieldOf(info, 'maxmemory');
  if (used === null || max === null || max === 0) return null;
  return used / max;
}

/** Whether visitor writes must give way at `ratio` (a ratio of `null` guards nothing). */
export const shedsVisitors = (ratio: number | null): boolean => ratio !== null && ratio >= VISITOR_SHED_MEMORY_RATIO;
