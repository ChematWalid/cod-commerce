import type { PropsWithChildren, ReactNode } from 'react';

/**
 * A table row's secondary facts, shown under its title on a phone only, where their own columns are hidden. The row's
 * menu still opens the full record.
 */
export function PhoneDetails({ children }: PropsWithChildren): ReactNode {
  return <span className="text-muted-foreground flex flex-wrap gap-x-3 text-xs font-normal md:hidden">{children}</span>;
}
