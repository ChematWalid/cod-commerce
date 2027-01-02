import type { ReactNode } from 'react';

interface ErrorTextProps {
  readonly id?: string;
  readonly children: ReactNode;
}

/** What is wrong with a field or a save, read out when it appears. */
export function ErrorText({ id, children }: ErrorTextProps): ReactNode {
  return (
    <p id={id} role="alert" className="text-destructive text-sm">
      {children}
    </p>
  );
}
