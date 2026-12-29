import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { type PropsWithChildren, type ReactNode, useEffect, useRef } from 'react';

type PanelFrameProps = PropsWithChildren<{
  readonly testId: string;
  readonly title: string;
  readonly hint: string | null;
  readonly step: string;
  readonly isBusy?: boolean;
  readonly onBack: () => void;
}>;

export function PanelFrame({
  testId,
  title,
  hint,
  step,
  isBusy = false,
  onBack,
  children,
}: PanelFrameProps): ReactNode {
  const { i18n } = useLingui();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [step]);
  return (
    <section data-testid={testId} aria-label={title} className="@container grid grid-cols-1 gap-4">
      <div>
        <TapButton variant="outline" disabled={isBusy} onClick={onBack}>
          {i18n._('inventory.back')}
        </TapButton>
      </div>
      <div className="grid gap-1">
        <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
          {title}
        </h2>
        {hint !== null && <p className="text-muted-foreground max-w-prose text-sm">{hint}</p>}
      </div>
      {children}
    </section>
  );
}
