import type { OrderDetailAcceptance } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ACCEPTANCE_CARD_TEST_ID, ACCEPTANCE_CARD_TEXT_IDS } from '../constants';
import type { OrderDetailDto } from '../dto';

interface AcceptanceCardProps {
  readonly acceptance: OrderDetailAcceptance;
  readonly order: Pick<OrderDetailDto, 'allowedActions'>;
  readonly ready: boolean;
  readonly onSelect: (action: string) => void;
}

const CORRECT = 'correct_acceptance';

export function AcceptanceCard({ acceptance, order, ready, onSelect }: AcceptanceCardProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div data-testid={ACCEPTANCE_CARD_TEST_ID} className="grid justify-items-start gap-3">
      <p className="text-sm text-pretty">{i18n._(ACCEPTANCE_CARD_TEXT_IDS[acceptance.kind].body)}</p>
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
