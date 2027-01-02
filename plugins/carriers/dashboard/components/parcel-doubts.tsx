import { LtrRun, type OrderParcelNoticeProps } from '@cod/plugin-merchant-shell/shell-api';
import { type DoubtAnswer, isolateName, type ParcelDoubtView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Alert, AlertDescription, Button, useLocalFormat } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { DOUBT_TEST_ID } from '../constants';
import { answerTextsOf, doubtMessageIdOf } from '../model/parcel-doubt';
import { ParcelAnswerDialog } from './parcel-answer-dialog';

interface ParcelDoubtsProps extends OrderParcelNoticeProps {
  readonly doubts: readonly ParcelDoubtView[];
  readonly canSettle: boolean;
}

export function DoubtText({
  doubt,
  canSettle,
}: {
  readonly doubt: ParcelDoubtView;
  readonly canSettle: boolean;
}): ReactNode {
  const { i18n } = useLingui();
  const { formatDate } = useLocalFormat();
  const isUnknown = doubt.state === 'inDoubt';
  const values = {
    name: isolateName(doubt.agent.name),
    date: formatDate(doubt.sentAt, { dateStyle: 'medium', timeStyle: 'short' }),
  };
  return (
    <>
      <p>{i18n._(doubtMessageIdOf(doubt), values)}</p>
      {doubt.foundNumber !== null && (
        <p>
          {i18n._('carriers.shipment-tracking-number')} <LtrRun>{doubt.foundNumber}</LtrRun>
        </p>
      )}
      {isUnknown && (
        <p>{i18n._(doubt.isCarrierStillAsked ? 'carriers.doubt-still-asked' : 'carriers.doubt-not-asked')}</p>
      )}
      {!canSettle && doubt.answers.length > 0 && <p>{i18n._('carriers.doubt-needs-permission')}</p>}
    </>
  );
}

function NoticeButton({ label, onClick }: { readonly label: string; readonly onClick: () => void }): ReactNode {
  return (
    <Button type="button" variant="outline" className="text-foreground min-h-11" onClick={onClick}>
      {label}
    </Button>
  );
}

function DoubtNotice({ doubt, ...props }: { readonly doubt: ParcelDoubtView } & ParcelDoubtsProps): ReactNode {
  const { i18n } = useLingui();
  const [answer, setAnswer] = useState<DoubtAnswer | null>(null);
  const { scope, orderId, canSettle, onDispatch, onChanged } = props;
  const close = (): void => {
    setAnswer(null);
  };
  const answers = canSettle ? doubt.answers : [];
  const sendAgain = canSettle && doubt.state === 'inDoubt' ? onDispatch : null;
  return (
    <Alert data-testid={DOUBT_TEST_ID} data-parcel={doubt.parcelId} variant="destructive">
      <AlertDescription className="grid gap-3">
        <DoubtText doubt={doubt} canSettle={canSettle} />
        <div className="flex flex-wrap gap-2">
          {answers.map((one) => (
            <NoticeButton
              key={one}
              label={i18n._(answerTextsOf(doubt, one).label)}
              onClick={() => {
                setAnswer(one);
              }}
            />
          ))}
          {sendAgain !== null && <NoticeButton label={i18n._('carriers.dispatch-resend')} onClick={sendAgain} />}
        </div>
      </AlertDescription>
      {answer !== null && (
        <ParcelAnswerDialog {...{ scope, orderId, doubt, answer, onChanged }} onAnswered={close} onClose={close} />
      )}
    </Alert>
  );
}

export function ParcelDoubts(props: ParcelDoubtsProps): ReactNode {
  return props.doubts.map((doubt) => <DoubtNotice key={doubt.parcelId} {...props} doubt={doubt} />);
}
