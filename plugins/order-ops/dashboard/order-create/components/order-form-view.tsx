import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { type ReactNode, useId, useMemo, useState } from 'react';
import type { FormBinding } from '../hooks/use-order-form';
import type { OrderSubmit } from '../hooks/use-order-submit';
import { mergedLines } from '../model/form';
import type { PricingView } from '../model/pricing';
import { BuyerSection, type BuyerLocks } from './buyer-section';
import { LineList } from './line-list';
import { ProductPickerDialog } from './product-picker-dialog';
import { SummaryCard } from './summary-card';

export function Section({ titleId, children }: { readonly titleId: string; readonly children: ReactNode }): ReactNode {
  const { i18n } = useLingui();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="bg-card border-border rounded-lg border p-4">
      <h2 id={headingId} className="mb-3 text-base font-semibold text-balance">
        {i18n._(titleId)}
      </h2>
      {children}
    </section>
  );
}

export interface OrderFormViewProps {
  readonly binding: FormBinding;
  readonly scope: StoreScope | null;
  readonly pricing: PricingView;
  readonly submit: OrderSubmit;
  readonly blockId: string | null;
  readonly locks: BuyerLocks;
  /** True when the order's items can no longer change. */
  readonly linesLocked: boolean;
  readonly mayTypeShipping: boolean;
  readonly submitLabelId: string;
  /** Notices, the duplicate banner and the store choice, above the sections. */
  readonly top: ReactNode;
  /** The cart's heading, where "Products" would not say which ones. */
  readonly linesTitleId?: string;
  /** The total's label, where "Total" would not say which money it is. */
  readonly totalLabelId?: string;
  /** More of the server's money, under the total (an exchange's amounts). */
  readonly summaryExtra?: ReactNode;
}

type LinesSectionProps = Pick<OrderFormViewProps, 'binding' | 'scope' | 'pricing' | 'linesLocked' | 'linesTitleId'>;

/** The cart and the dialog that adds to it. */
function LinesSection(props: LinesSectionProps): ReactNode {
  const { binding, scope, pricing, linesLocked, linesTitleId = 'order-ops.form-lines-title' } = props;
  const [picking, setPicking] = useState(false);
  const unavailable = useMemo(() => new Set(pricing.unavailableVariantIds), [pricing.unavailableVariantIds]);
  return (
    <Section titleId={linesTitleId}>
      <LineList
        lines={binding.form.lines}
        unavailable={unavailable}
        lineTotals={pricing.lineTotals}
        locked={linesLocked || scope === null}
        onChange={(lines) => {
          binding.patch({ lines });
        }}
        onAdd={() => {
          setPicking(true);
        }}
      />
      {picking && (
        <ProductPickerDialog
          scope={scope}
          onAdd={(added) => {
            binding.patch({ lines: mergedLines([...binding.form.lines, ...added]) });
          }}
          onClose={() => {
            setPicking(false);
          }}
        />
      )}
    </Section>
  );
}

/**
 * The form the create, duplicate, exchange and edit pages share: cart, buyer, then the total and the one action, in reading
 * order; a second column from 64rem puts the total beside them. It holds no rule: what to show comes from the server.
 */
export function OrderFormView(props: OrderFormViewProps): ReactNode {
  const { binding, scope } = props;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <div className="grid min-w-0 gap-4">
        {props.top}
        <LinesSection {...props} />
        <Section titleId="order-ops.form-buyer-title">
          <BuyerSection binding={binding} scope={scope} locks={props.locks} />
        </Section>
      </div>
      <div className="lg:sticky lg:top-4">
        <Section titleId="order-ops.form-summary-title">
          <SummaryCard
            binding={binding}
            pricing={props.pricing}
            submit={props.submit}
            blockId={props.blockId}
            mayTypeShipping={props.mayTypeShipping}
            submitLabelId={props.submitLabelId}
            totalLabelId={props.totalLabelId}
            extra={props.summaryExtra}
          />
        </Section>
      </div>
    </div>
  );
}
