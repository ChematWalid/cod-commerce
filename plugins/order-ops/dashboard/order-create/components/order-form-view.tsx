import type { ReactNode } from 'react';
import type { OrderSubmit } from '../hooks/use-order-submit';
import { BuyerSection, type BuyerLocks } from './buyer-section';
import { LinesSection, type LinesSectionProps } from './lines-section';
import { Section } from './section';
import { SummaryCard } from './summary-card';

export interface OrderFormViewProps extends LinesSectionProps {
  readonly submit: OrderSubmit;
  readonly blockId: string | null;
  readonly locks: BuyerLocks;
  readonly mayTypeShipping: boolean;
  readonly submitLabelId: string;
  readonly top: ReactNode;
  readonly totalLabelId?: string;
  readonly summaryExtra?: ReactNode;
}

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
