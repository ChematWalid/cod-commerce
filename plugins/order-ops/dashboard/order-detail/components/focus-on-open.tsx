import { type ReactNode, useEffect, useRef } from 'react';

interface FocusOnOpenProps {
  readonly label?: string;
  readonly children: ReactNode;
}

export function FocusOnOpen({ label, children }: FocusOnOpenProps): ReactNode {
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    group.current?.focus();
  }, []);
  return (
    <div ref={group} role="group" aria-label={label} tabIndex={-1} className="grid grid-cols-1 gap-4 outline-none">
      {children}
    </div>
  );
}
