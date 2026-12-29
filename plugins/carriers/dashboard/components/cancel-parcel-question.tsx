import { type CancelParcelQuestionProps, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import type { ParcelDoubtView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { CANCEL_NEVER_SENT_TEST_ID, CANCEL_QUESTION_TEST_ID, CARRIERS_QUERY_KEY, SETTLE_DOUBT_KEY } from '../constants';
import { useParcelDoubts } from '../dispatch-queries';
import { mayAllBeNeverSent, unansweredOf } from '../model/parcel-doubt';
import { ParcelAnswerDialog } from './parcel-answer-dialog';
import { DoubtText } from './parcel-doubts';
import { LoadError, LoadingRows } from './states';
import { UndispatchOffer } from './undispatch-offer';
import { UnfollowedParcels } from './unfollowed-parcels';

type Step =
  | { readonly kind: 'question' }
  | { readonly kind: 'neverSent'; readonly parcelIds: readonly string[] }
  | { readonly kind: 'sent'; readonly doubt: ParcelDoubtView }
  | { readonly kind: 'shipped' };

interface QuestionDialogProps {
  readonly titleId: string;
  readonly bodyId: string;
  readonly closeId: string;
  readonly onClose: () => void;
  readonly children?: ReactNode;
  readonly action?: ReactNode;
}

function QuestionDialog({ titleId, bodyId, closeId, onClose, children, action }: QuestionDialogProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent data-testid={CANCEL_QUESTION_TEST_ID}>
        <DialogHeader>
          <DialogTitle>{i18n._(titleId)}</DialogTitle>
          <DialogDescription>{i18n._(bodyId)}</DialogDescription>
        </DialogHeader>
        {children}
        <DialogFooter>
          <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
            {i18n._(closeId)}
          </Button>
          {action}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface AskProps {
  readonly doubts: readonly ParcelDoubtView[];
  readonly onStep: (step: Step) => void;
  readonly onClose: () => void;
}

function NeverSentButton({ doubts, onStep }: Omit<AskProps, 'onClose'>): ReactNode {
  const { i18n } = useLingui();
  if (!mayAllBeNeverSent(doubts)) return null;
  return (
    <Button
      type="button"
      className="min-h-11"
      data-testid={CANCEL_NEVER_SENT_TEST_ID}
      onClick={() => {
        onStep({ kind: 'neverSent', parcelIds: doubts.map(({ parcelId }) => parcelId) });
      }}
    >
      {i18n._('carriers.cancel-question-no', { count: doubts.length })}
    </Button>
  );
}

function AskWhetherSent({ doubts, onStep, onClose }: AskProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <QuestionDialog
      titleId="carriers.cancel-question-title"
      bodyId="carriers.cancel-question-body"
      closeId="carriers.cancel-question-keep"
      onClose={onClose}
      action={<NeverSentButton doubts={doubts} onStep={onStep} />}
    >
      <ul className="grid gap-3">
        {doubts.map((doubt) => (
          <li key={doubt.parcelId} className="grid justify-items-start gap-2 rounded-md border p-3 text-sm">
            <DoubtText doubt={doubt} canSettle />
            {doubt.answers.includes('carrierHasIt') && (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => {
                  onStep({ kind: 'sent', doubt });
                }}
              >
                {i18n._('carriers.cancel-question-yes')}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </QuestionDialog>
  );
}

interface AnswerStepsProps extends Pick<CancelParcelQuestionProps, 'scope' | 'orderId' | 'onChanged' | 'onClose'> {
  readonly formFor: (neverSentParcelIds: readonly string[]) => ReactNode;
}

function AnswerSteps({ scope, orderId, formFor, onChanged, onClose }: AnswerStepsProps): ReactNode {
  const [step, setStep] = useState<Step>({ kind: 'question' });
  const doubts = useParcelDoubts(scope, orderId, true);
  const closeAnswered = (): void => {
    onChanged();
    onClose();
  };
  if (step.kind === 'shipped') return <UndispatchOffer {...{ scope, orderId }} onClose={closeAnswered} />;
  if (step.kind === 'neverSent') return formFor(step.parcelIds);
  if (step.kind === 'sent') {
    return (
      <ParcelAnswerDialog
        {...{ scope, orderId, onClose }}
        doubt={step.doubt}
        answer="carrierHasIt"
        onChanged={() => undefined}
        onAnswered={({ outcome }) => {
          if (outcome === 'shipped') setStep({ kind: 'shipped' });
          else closeAnswered();
        }}
      />
    );
  }
  if (doubts.data === undefined) {
    return (
      <QuestionDialog
        titleId="carriers.cancel-question-title"
        bodyId="carriers.cancel-question-checking"
        closeId="carriers.cancel-question-keep"
        onClose={onClose}
      >
        {doubts.isError ? <LoadError error={doubts.error} onRetry={() => void doubts.refetch()} /> : <LoadingRows />}
      </QuestionDialog>
    );
  }
  const unanswered = unansweredOf(doubts.data);
  if (unanswered.length === 0) return formFor([]);
  return <AskWhetherSent doubts={unanswered} onStep={setStep} onClose={onClose} />;
}

export function CancelParcelQuestion(props: CancelParcelQuestionProps): ReactNode {
  const { scope, orderId, children, onChanged, onClose } = props;
  const [awaitsAnswer] = useState(props.awaitsAnswer);
  const canSettle = useHeldPermissions(scope).has(SETTLE_DOUBT_KEY);
  const queryClient = useQueryClient();
  const formFor = (neverSentParcelIds: readonly string[]): ReactNode =>
    children({
      neverSentParcelIds,
      notice: canSettle ? <UnfollowedParcels scope={scope} orderId={orderId} /> : null,
      onCancelled: () => void queryClient.invalidateQueries({ queryKey: CARRIERS_QUERY_KEY }),
    });
  if (awaitsAnswer === false) return formFor([]);
  if (canSettle) return <AnswerSteps {...{ scope, orderId, formFor, onChanged, onClose }} />;
  if (awaitsAnswer === null) return formFor([]);
  return (
    <QuestionDialog
      titleId="carriers.cancel-needs-answer-title"
      bodyId="carriers.cancel-needs-answer-body"
      closeId="carriers.cancel-question-keep"
      onClose={onClose}
    />
  );
}
