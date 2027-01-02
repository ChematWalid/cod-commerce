import { useLingui } from '@lingui/react';
import { type PropsWithChildren, type ReactNode, useEffect, useRef } from 'react';
import { TapButton } from './tap-button';

type PanelFrameProps = PropsWithChildren<{
  readonly testId: string;
  readonly backId: string;
  readonly title: string;
  readonly hint: string | null;
  readonly step: string;
  readonly isBusy?: boolean;
  readonly onBack: () => void;
}>;

/** A view opened in place of a page's list: its way back, and its title, which takes the focus at each `step`. */
export function PanelFrame({
  testId,
  backId,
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
          {i18n._(backId)}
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
