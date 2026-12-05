import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { Money } from '../../order-detail/components/atoms';
import { DUPLICATE_BANNER_TEST_ID } from '../constants';

interface DuplicateBannerProps {
  /** The source order's number; null when it has none. */
  readonly copiedFrom: string | null;
  /** The total the source order was placed at. */
  readonly originalTotal: number;
  /** Today's total of the form as it stands (the live quote), or the prefill's before it answers. */
  readonly calculatedTotal: number;
}

/**
 * Tells the agent this is a copy and what it will cost now. The new order is always placed at the calculated total
 * (D4110): the original is shown for comparison only, there is no choice to keep it.
 */
export function DuplicateBanner({ copiedFrom, originalTotal, calculatedTotal }: DuplicateBannerProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div
      data-testid={DUPLICATE_BANNER_TEST_ID}
      className="border-warning bg-warning/10 rounded-md border-s-4 p-3 text-sm"
    >
      <p className="font-medium">
        {copiedFrom === null ? (
          i18n._('order-ops.form-duplicate-title-plain')
        ) : (
          <>
            {i18n._('order-ops.form-duplicate-title')} <LtrRun>{copiedFrom}</LtrRun>
          </>
        )}
      </p>
      <dl className="mt-2 grid gap-1">
        <div className="flex flex-wrap justify-between gap-x-3">
          <dt>{i18n._('order-ops.form-duplicate-original')}</dt>
          <dd>
            <Money amount={originalTotal} />
          </dd>
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 font-medium">
          <dt>{i18n._('order-ops.form-duplicate-calculated')}</dt>
          <dd>
            <Money amount={calculatedTotal} />
          </dd>
        </div>
      </dl>
      <p className="text-muted-foreground mt-2 text-pretty">{i18n._('order-ops.form-duplicate-note')}</p>
    </div>
  );
}
