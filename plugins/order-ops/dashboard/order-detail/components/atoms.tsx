import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { formatAmount, formatDzdAmount, type StatusColor } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { COLOR_SWATCH_CLASSES } from '../../model/colors';
import type { PillStyle } from '../model/pills';

/** A status as a coloured dot and its words, so colour is never the only signal. */
export function Pill({ tone, children }: { readonly tone: StatusColor; readonly children: ReactNode }): ReactNode {
  return (
    <span className="border-border inline-flex min-h-7 items-center gap-1.5 rounded-full border px-2.5 text-sm">
      <span aria-hidden className={`${COLOR_SWATCH_CLASSES[tone]} size-2.5 shrink-0 rounded-full`} />
      {children}
    </span>
  );
}

/** A pill of the page's own status tables, its words translated. */
export function ModelPill({ pill }: { readonly pill: PillStyle }): ReactNode {
  const { i18n } = useLingui();
  return <Pill tone={pill.tone}>{i18n._(pill.labelId)}</Pill>;
}

/** A whole-DZD amount with its currency, set apart from the sentence around it. */
export function Money({ amount }: { readonly amount: number }): ReactNode {
  const { i18n } = useLingui();
  return <bdi className="tabular-nums">{formatDzdAmount(amount, i18n.locale)}</bdi>;
}

/** A count or number in reading order inside right-to-left text. */
export function Count({ value }: { readonly value: number }): ReactNode {
  const { i18n } = useLingui();
  return (
    <span className="tabular-nums">
      <LtrRun>{formatAmount(value, i18n.locale)}</LtrRun>
    </span>
  );
}

/** A label and its value, stacked on a phone and side by side from a card's own width. */
export function Fact({ labelId, children }: { readonly labelId: string; readonly children: ReactNode }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-0.5">
      <dt className="text-muted-foreground text-xs">{i18n._(labelId)}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  );
}

/** "from → to": the arrow turns to point the reading direction in right-to-left text. */
export function Arrow(): ReactNode {
  return (
    <span aria-hidden className="inline-block rtl:rotate-180">
      →
    </span>
  );
}
