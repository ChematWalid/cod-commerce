import { COD_ORDER_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { buttonVariants, cn } from '@vendure/dashboard';
import type { ReactNode } from 'react';

export const LINK = cn(buttonVariants({ variant: 'outline' }), 'h-auto min-h-11 whitespace-normal text-center');

interface LinkedOrderProps {
  readonly orderId: string;
  readonly textId: string;
  readonly linkId: string;
  readonly values?: Readonly<Record<string, string>>;
}

export function LinkedOrder({ orderId, textId, linkId, values }: LinkedOrderProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <p className="text-sm text-pretty">{i18n._(textId, values)}</p>
      <Link to={COD_ORDER_ROUTES.detail} params={{ orderId }} className={LINK}>
        {i18n._(linkId, values)}
      </Link>
    </>
  );
}
