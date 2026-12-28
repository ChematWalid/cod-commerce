import { Input, Label } from '@vendure/dashboard';
import { type ComponentProps, type ReactNode, useId } from 'react';

/** A value an option can hold that stands for "no filter". */
export const ANY_VALUE = 'any';

type SearchFieldProps = Pick<ComponentProps<typeof Input>, 'value' | 'maxLength' | 'onChange'> & {
  readonly label: string;
};

/** A labelled search box, as high as the filters beside it. */
export function SearchField({ label, ...props }: SearchFieldProps): ReactNode {
  const id = useId();
  return (
    <div className="grid w-full gap-1 sm:w-64">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="search" className="min-h-11" {...props} />
    </div>
  );
}
