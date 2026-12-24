import { DELIVERY_PRICING_ERROR_CODES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Alert, AlertDescription, Button } from '@vendure/dashboard';
import { type ReactNode, type RefObject, useState } from 'react';
import { PRICING_RELOAD_TEST_ID, PRICING_STALE_TEST_ID } from '../constants';
import { isStaleSave } from '../model/list-view';

interface StaleNoticeProps {
  /** What the last save answered; the notice shows only for a stale one. */
  readonly error: unknown;
  /** Reads the option again; false when that failed, and the notice stays. */
  readonly onReload: () => Promise<boolean>;
  /** Takes the keyboard focus once the notice, and its button, are gone. */
  readonly focusAfter: RefObject<HTMLElement | null>;
}

/** Stays on the page after a save refused because the prices changed meanwhile (issue 711), with the way on. */
export function StaleNotice({ error, onReload, focusAfter }: StaleNoticeProps): ReactNode {
  const { i18n } = useLingui();
  const [reloading, setReloading] = useState(false);
  if (!isStaleSave(error)) return null;
  const reload = async (): Promise<void> => {
    setReloading(true);
    const done = await onReload();
    setReloading(false);
    if (done) focusAfter.current?.focus();
  };
  return (
    <Alert variant="destructive" data-testid={PRICING_STALE_TEST_ID} className="mb-4 text-start">
      <AlertDescription className="grid justify-items-start gap-2">
        {i18n._(DELIVERY_PRICING_ERROR_CODES.STALE)}
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid={PRICING_RELOAD_TEST_ID}
          disabled={reloading}
          onClick={() => {
            void reload();
          }}
        >
          {i18n._('delivery-pricing.reload')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
