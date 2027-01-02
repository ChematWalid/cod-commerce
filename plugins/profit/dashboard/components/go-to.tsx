import { isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { buttonVariants, cn } from '@vendure/dashboard';
import type { ReactNode } from 'react';

export interface Place {
  readonly to: string;
  readonly search: Readonly<Record<string, string>>;
}

interface PlaceLinkProps {
  readonly place: Place;
  readonly name?: string | undefined;
  readonly className?: string | undefined;
  readonly children: ReactNode;
}

export function PlaceLink({ place, name, className, children }: PlaceLinkProps): ReactNode {
  return (
    <Link {...place} aria-label={name} className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11', className)}>
      {children}
    </Link>
  );
}

interface GoToProps {
  readonly labelId: string;
  readonly of?: string;
  readonly place: Place;
}

export function GoTo({ labelId, of, place }: GoToProps): ReactNode {
  const { i18n } = useLingui();
  const label = i18n._(labelId);
  const name = of === undefined ? undefined : i18n._('profit.link-of', { label, name: isolateName(of) });
  return (
    <PlaceLink place={place} name={name}>
      {label}
    </PlaceLink>
  );
}
