import { ChoiceGroup } from '@cod/plugin-merchant-shell/shell-api';
import { isolateLtr, isolateName, type StockCountQuestion } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useLocalFormat } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { COUNT_QUESTION_TEST_ID } from '../constants';
import type { Count } from '../hooks/use-count';
import { LoadError, LoadingRows } from './list-states';

const ANSWER_LABEL_IDS = { yes: 'inventory.count-yes', no: 'inventory.count-no' } as const;

interface AnswerProps {
  readonly answers: Readonly<Record<string, boolean>>;
  readonly isAsked: boolean;
  readonly onAnswer: (shipmentId: string, isCounted: boolean) => void;
}

interface Legend {
  readonly legendId: string;
  readonly legendValues: Readonly<Record<string, string | number>>;
}

function Question({
  question,
  answers,
  isAsked,
  onAnswer,
}: AnswerProps & { readonly question: StockCountQuestion }): ReactNode {
  const { formatDate } = useLocalFormat();
  const { shipmentId, units, orderNumber, packedAt, company } = question;
  const legend: Legend =
    orderNumber === null
      ? {
          legendId: 'inventory.count-question-hidden',
          legendValues: {
            count: units,
            date: formatDate(packedAt, { dateStyle: 'medium' }),
            company: isolateName(company),
          },
        }
      : { legendId: 'inventory.count-question', legendValues: { count: units, order: isolateLtr(orderNumber) } };
  const answer = answers[shipmentId];
  const value = answer === true ? 'yes' : 'no';
  return (
    <ChoiceGroup
      {...legend}
      testId={COUNT_QUESTION_TEST_ID}
      value={answer === undefined ? undefined : value}
      labelIds={ANSWER_LABEL_IDS}
      errorId={isAsked && answer === undefined ? 'inventory.count-answer-needed' : undefined}
      onChange={(next) => {
        onAnswer(shipmentId, next === 'yes');
      }}
    />
  );
}

export function CountQuestions({ count, ...answering }: AnswerProps & { readonly count: Count }): ReactNode {
  const { i18n } = useLingui();
  const { questions, awaitingPickup } = count.view;
  if (!count.isCount) return null;
  if (count.isReading) return <LoadingRows />;
  if (count.error !== null) return <LoadError error={count.error} onRetry={count.readAgain} />;
  return (
    <>
      {questions.map((question) => (
        <Question key={question.shipmentId} question={question} {...answering} />
      ))}
      {awaitingPickup > 0 && (
        <p className="text-sm">{i18n._('inventory.count-leave-out', { count: awaitingPickup })}</p>
      )}
    </>
  );
}
