import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { type ReturnRow, TO_GIVE_BACK_LINK } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { REFUNDS_KEY } from '../constants';

const REFUNDED_KINDS: ReadonlySet<ReturnRow['kind']> = new Set(['after-delivery', 'exchange']);

interface SeeRefundsProps {
  readonly scope: StoreScope | null;
  readonly kind: ReturnRow['kind'];
}

export function SeeRefunds({ scope, kind }: SeeRefundsProps): ReactNode {
  const { i18n } = useLingui();
  const held = useHeldPermissions(scope);
  if (!REFUNDED_KINDS.has(kind) || !held.has(REFUNDS_KEY)) return null;
  return (
    <Link {...TO_GIVE_BACK_LINK} className="inline-flex min-h-11 items-center text-sm underline underline-offset-2">
      {i18n._('returns.see-refunds')}
    </Link>
  );
}
