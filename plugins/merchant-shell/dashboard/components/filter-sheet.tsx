import {
  Badge,
  Button,
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@vendure/dashboard';
import type { PropsWithChildren, ReactNode } from 'react';

type FilterSheetProps = PropsWithChildren<{
  /** The button's words and the panel's title. */
  readonly label: string;
  readonly hint: string;
  readonly doneLabel: string;
  /** How many of the panel's filters are on. */
  readonly count: number;
  readonly triggerTestId: string;
  readonly panelTestId: string;
  readonly triggerClassName?: string;
}>;

/** A list page's "More filters": a side panel of filters, opened from a button that counts the ones that are on. */
export function FilterSheet({ children, count, ...props }: FilterSheetProps): ReactNode {
  const { label, hint, doneLabel, triggerTestId, panelTestId, triggerClassName } = props;
  return (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" data-testid={triggerTestId} className={triggerClassName} />}>
        {label}
        {count > 0 && <Badge variant="outline">{count}</Badge>}
      </SheetTrigger>
      <SheetContent data-testid={panelTestId}>
        <SheetHeader>
          <SheetTitle>{label}</SheetTitle>
          <SheetDescription>{hint}</SheetDescription>
        </SheetHeader>
        <div className="grid gap-4 overflow-y-auto px-4 pb-4">{children}</div>
        <SheetFooter>
          <SheetClose render={<Button />}>{doneLabel}</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
