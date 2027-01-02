import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import {
  DISPATCH_ROUTES,
  type DoubtAnswer,
  type ParcelDoubtView,
  type SettledDoubtView,
  type SettleDoubtRequest,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button, DialogFooter } from '@vendure/dashboard';
import { type ReactNode, type SyntheticEvent, useState } from 'react';
import { answerTextsOf, settledMessageOf } from '../model/parcel-doubt';
import { useCarrierWrite } from '../queries';

export interface ParcelAnswerProps {
  readonly scope: StoreScope | null;
  readonly orderId: string;
  readonly doubt: ParcelDoubtView;
  readonly answer: DoubtAnswer;
  readonly onClose: () => void;
  readonly onAnswered: (settled: SettledDoubtView) => void;
  readonly onChanged: () => void;
}

interface AnswerFormProps extends ParcelAnswerProps {
  readonly body: SettleDoubtRequest | null;
  readonly children: (isChecked: boolean) => ReactNode;
}

export function ParcelAnswerForm({ body, children, ...props }: AnswerFormProps): ReactNode {
  const { scope, orderId, doubt, answer, onClose, onAnswered, onChanged } = props;
  const { i18n } = useLingui();
  const [isChecked, setIsChecked] = useState(false);
  const write = useCarrierWrite(scope, { onSettled: onChanged });
  const submit = (event: SyntheticEvent): void => {
    event.preventDefault();
    setIsChecked(true);
    if (body === null) return;
    const path = DISPATCH_ROUTES.settleDoubt.replace(':id', orderId);
    const done = (settled: unknown) => settledMessageOf(settled as SettledDoubtView);
    write.mutate(
      { path, method: 'POST', body, done },
      {
        onSuccess: (settled) => {
          onAnswered(settled as SettledDoubtView);
        },
      },
    );
  };
  return (
    <form className="grid gap-4" noValidate onSubmit={submit}>
      {children(isChecked)}
      <DialogFooter>
        <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
          {i18n._('carriers.cancel')}
        </Button>
        <Button type="submit" className="min-h-11" disabled={write.isPending} aria-busy={write.isPending}>
          {i18n._(answerTextsOf(doubt, answer).label)}
        </Button>
      </DialogFooter>
    </form>
  );
}
