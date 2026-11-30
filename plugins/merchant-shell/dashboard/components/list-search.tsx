import { Input } from '@vendure/dashboard';
import type { ComponentProps, ReactNode } from 'react';

type ListSearchProps = Omit<ComponentProps<typeof Input>, 'type' | 'aria-label' | 'placeholder' | 'className'> & {
  /** The visible placeholder, also the field's accessible name. */
  readonly label: string;
};

/** The search field of a list page: one width on every list, full width on a phone. */
export function ListSearch({ label, ...props }: ListSearchProps): ReactNode {
  return <Input type="search" className="w-full sm:w-64" aria-label={label} placeholder={label} {...props} />;
}
