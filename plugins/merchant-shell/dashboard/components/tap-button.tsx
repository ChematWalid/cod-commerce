import { Button } from '@vendure/dashboard';
import type { ComponentProps, ReactNode } from 'react';

/** A button at the 44 px touch target. */
export function TapButton({ className = '', ...props }: ComponentProps<typeof Button>): ReactNode {
  return <Button className={typeof className === 'string' ? `min-h-11 ${className}` : className} {...props} />;
}
