import type { PermissionKey } from './catalog';

/** Which of the jobs a member may do: a job needs every key it names. */
export const jobsHeld = <Job extends string>(
  keysOf: Readonly<Record<Job, readonly PermissionKey[]>>,
  held: ReadonlySet<string>,
): Readonly<Record<Job, boolean>> => {
  const jobs = Object.entries<readonly PermissionKey[]>(keysOf);
  return Object.fromEntries(jobs.map(([job, keys]) => [job, keys.every((key) => held.has(key))])) as Record<
    Job,
    boolean
  >;
};
