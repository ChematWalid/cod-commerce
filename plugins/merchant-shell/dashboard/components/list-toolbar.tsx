import type { PropsWithChildren, ReactNode } from 'react';

/**
 * The row of a list page's search and filters, under its status tabs. Every list page uses it, so the controls sit in
 * the same place; each control is full width on a phone and its own width from `sm` (`ListSearch`, the filter selects).
 */
export function ListToolbar({ children }: PropsWithChildren): ReactNode {
  return <div className="flex flex-wrap items-end gap-3">{children}</div>;
}
