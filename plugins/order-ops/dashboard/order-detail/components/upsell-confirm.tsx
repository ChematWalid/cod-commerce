import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import { type ReactNode, useEffect, useRef } from 'react';
import type { UpsellSwitch } from '../hooks/use-upsell-switch';
import { signedAmountOf, type SwitchStep } from '../model/upsell';
import { Money } from './atoms';

/** A change in what the order costs, signed and set apart so Arabic text never reorders it. */
export function Delta({ delta }: { readonly delta: number }): ReactNode {
  const { i18n } = useLingui();
  return (
    <bdi dir="ltr" className="tabular-nums">
      {signedAmountOf(delta, i18n.locale)}
    </bdi>
  );
}

/** What the confirmation says: prices moved (alert), a refusal (alert), and the total being confirmed (polite). */
function ConfirmNotices({ step, failure }: { readonly step: SwitchStep; readonly failure: string | null }): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      {step.phase === 'changed' && (
        <p role="alert" className="text-sm text-pretty">
          {i18n._('order-ops.upsell-prices-changed')}
        </p>
      )}
      {failure !== null && (
        <p role="alert" className="text-destructive text-sm">
          {failure}
        </p>
      )}
      <p className="text-sm text-pretty" aria-live="polite">
        {i18n._('order-ops.upsell-new-total')} <Money amount={step.total} /> (<Delta delta={step.delta} />)
      </p>
    </>
  );
}

interface ConfirmBarProps {
  readonly step: SwitchStep;
  readonly flow: Pick<UpsellSwitch, 'pending' | 'failure' | 'confirm' | 'cancel'>;
}

/** Under the asked row: what changes, a notice when prices moved since the list was read, and Confirm / Keep. */
export function ConfirmBar({ step, flow }: ConfirmBarProps): ReactNode {
  const { pending, failure } = flow;
  const onCancel = flow.cancel;
  const { i18n } = useLingui();
  const confirm = useRef<HTMLButtonElement>(null);
  // The asked row's Confirm takes focus, so a keyboard or screen-reader user lands on the decision.
  useEffect(() => {
    confirm.current?.focus();
  }, []);
  return (
    <div
      className="border-border grid gap-3 rounded-lg border border-dashed p-3"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !pending) onCancel();
      }}
    >
      <ConfirmNotices step={step} failure={failure} />
      <div className="flex flex-wrap gap-2">
        <Button
          ref={confirm}
          type="button"
          className="min-h-11"
          disabled={pending}
          aria-busy={pending}
          onClick={() => {
            flow.confirm(step);
          }}
        >
          {i18n._(step.phase === 'changed' ? 'order-ops.upsell-confirm-again' : 'order-ops.upsell-confirm')}
        </Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={onCancel}>
          {i18n._('order-ops.upsell-keep')}
        </Button>
      </div>
    </div>
  );
}
