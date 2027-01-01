import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { PAID_IN_FULL_TEST_ID } from '../constants';
import type { PaidInFull } from '../hooks/use-paid-in-full';

export function PaidInFullQuestion({
  paid,
  offersYes = false,
}: {
  readonly paid: PaidInFull;
  readonly offersYes?: boolean;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <div data-testid={PAID_IN_FULL_TEST_ID} className="grid justify-items-start gap-3">
      <p className="font-medium text-pretty">{i18n._('order-ops.paid-in-full-question')}</p>
      <p className="text-muted-foreground text-sm text-pretty">{i18n._('order-ops.paid-in-full-hint')}</p>
      <div className="flex flex-wrap gap-3">
        {offersYes && (
          <Button type="button" className="h-auto min-h-11 whitespace-normal" onClick={paid.yes}>
            {i18n._('order-ops.paid-in-full-yes')}
          </Button>
        )}
        <Button type="button" variant="outline" className="h-auto min-h-11 whitespace-normal" onClick={paid.no}>
          {i18n._('order-ops.paid-in-full-no')}
        </Button>
      </div>
      {paid.isRefused && (
        <p role="alert" className="text-sm text-pretty">
          {i18n._('order-ops.acceptance-not-allowed')}
        </p>
      )}
    </div>
  );
}
