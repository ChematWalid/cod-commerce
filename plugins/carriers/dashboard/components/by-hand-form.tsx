import { ChoiceGroup, TextAreaField, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { CARRIER_LIMITS, type CountedSinceView, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useLocalFormat } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { BY_HAND_COUNTED_TEST_ID, BY_HAND_GOODS_TEST_ID } from '../constants';
import {
  AT_COUNT_LABEL_IDS,
  type AtCountAnswer,
  byHandBodyOf,
  type ByHandForm,
  countKeyOf,
  GOODS_HINT_IDS,
  GOODS_LABEL_IDS,
  type GoodsAnswer,
  moneyMessageIdOf,
  NOTHING_SAID,
} from '../model/parcel-doubt';
import { ParcelAnswerForm, type ParcelAnswerProps } from './parcel-answer-form';

interface GoodsQuestionProps {
  readonly value: GoodsAnswer | undefined;
  readonly isChecked: boolean;
  readonly onChange: (value: GoodsAnswer) => void;
}

function GoodsQuestion({ value, isChecked, onChange }: GoodsQuestionProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <ChoiceGroup
        legendId="carriers.by-hand-question"
        testId={BY_HAND_GOODS_TEST_ID}
        value={value}
        labelIds={GOODS_LABEL_IDS}
        errorId={isChecked && value === undefined ? 'carriers.by-hand-answer-needed' : undefined}
        onChange={onChange}
      />
      <p className="text-muted-foreground text-sm" aria-live="polite">
        {value !== undefined && i18n._(GOODS_HINT_IDS[value])}
      </p>
    </>
  );
}

interface AtCountQuestionProps {
  readonly counted: CountedSinceView;
  readonly value: AtCountAnswer | undefined;
  readonly isChecked: boolean;
  readonly onChange: (value: AtCountAnswer) => void;
}

function AtCountQuestion({ counted, value, isChecked, onChange }: AtCountQuestionProps): ReactNode {
  const { formatDate } = useLocalFormat();
  return (
    <ChoiceGroup
      legendId="carriers.by-hand-counted"
      legendValues={{
        name: isolateName(counted.name),
        date: formatDate(counted.countedAt, { dateStyle: 'medium' }),
      }}
      testId={BY_HAND_COUNTED_TEST_ID}
      value={value}
      labelIds={AT_COUNT_LABEL_IDS}
      errorId={isChecked && value === undefined ? 'carriers.by-hand-counted-needed' : undefined}
      onChange={onChange}
    />
  );
}

interface AtCountQuestionsProps {
  readonly asked: readonly CountedSinceView[];
  readonly answers: ByHandForm['atCount'];
  readonly isChecked: boolean;
  readonly onChange: (answers: ByHandForm['atCount']) => void;
}

function AtCountQuestions({ asked, answers, isChecked, onChange }: AtCountQuestionsProps): ReactNode {
  return asked.map((counted) => {
    const key = countKeyOf(counted);
    return (
      <AtCountQuestion
        key={key}
        counted={counted}
        value={answers[key]}
        isChecked={isChecked}
        onChange={(next) => {
          onChange({ ...answers, [key]: next });
        }}
      />
    );
  });
}

export function ByHandAnswerForm(props: ParcelAnswerProps): ReactNode {
  const { i18n } = useLingui();
  const held = useHeldPermissions(props.scope);
  const [form, setForm] = useState<ByHandForm>(NOTHING_SAID);
  const { goods, note, atCount } = form;
  return (
    <ParcelAnswerForm {...props} body={byHandBodyOf(props.doubt, form)}>
      {(isChecked) => (
        <>
          <GoodsQuestion
            value={goods}
            isChecked={isChecked}
            onChange={(next) => {
              setForm({ ...form, goods: next });
            }}
          />
          <AtCountQuestions
            asked={goods === 'back' ? props.doubt.countedSince : []}
            answers={atCount}
            isChecked={isChecked}
            onChange={(next) => {
              setForm({ ...form, atCount: next });
            }}
          />
          <p className="text-sm">{i18n._(moneyMessageIdOf(held))}</p>
          <TextAreaField
            label={i18n._('carriers.by-hand-note')}
            maxLength={CARRIER_LIMITS.byHandNoteMax}
            value={note}
            onChange={(next) => {
              setForm({ ...form, note: next });
            }}
          />
        </>
      )}
    </ParcelAnswerForm>
  );
}
