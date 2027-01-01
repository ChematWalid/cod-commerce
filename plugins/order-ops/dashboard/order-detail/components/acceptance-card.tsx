import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ACCEPTANCE_CARD_TEST_ID } from '../constants';
import type { OrderDetailDto } from '../dto';

interface AcceptanceCardProps {
  readonly order: Pick<OrderDetailDto, 'acceptance' | 'allowedActions'>;
  readonly ready: boolean;
  readonly onSelect: (action: string) => void;
}

const CORRECT = 'correct_acceptance';

export function AcceptanceCard({ order, ready, onSelect }: AcceptanceCardProps): ReactNode {
  const { i18n } = useLingui();
  const isPartly = order.acceptance?.kind === 'partly-accepted';
  return (
    <div data-testid={ACCEPTANCE_CARD_TEST_ID} className="grid justify-items-start gap-3">
      <p className="text-sm text-pretty">
        {i18n._(isPartly ? 'order-ops.acceptance-card-partly' : 'order-ops.acceptance-card-paid')}
      </p>
      {order.allowedActions.includes(CORRECT) && (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={!ready}
          onClick={() => {
            onSelect(CORRECT);
          }}
        >
          {i18n._('order-ops.acceptance-correct')}
        </Button>
      )}
    </div>
  );
}
