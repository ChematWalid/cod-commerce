import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { buttonVariants, cn } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { RETURNS_PAGE_PATH, SEE_RETURNS_PERMISSION_KEY } from '../../constants';

/** The return is open: says so, and links to it for someone who may see returns. */
export function OpenedReturn({
  returnId,
  held,
}: {
  readonly returnId: string;
  readonly held: ReadonlySet<string>;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="status" className="grid justify-items-start gap-3">
      <p className="text-sm text-pretty">{i18n._('order-ops.goods-back-opened')}</p>
      {held.has(SEE_RETURNS_PERMISSION_KEY) && (
        <Link to={RETURNS_PAGE_PATH} search={{ returnId }} className={cn(buttonVariants(), 'min-h-11')}>
          {i18n._('order-ops.goods-back-view')}
        </Link>
      )}
    </div>
  );
}
