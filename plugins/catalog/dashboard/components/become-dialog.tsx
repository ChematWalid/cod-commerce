import { ErrorText, Modal, SelectField } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, type OptionInTheWay } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { BECOME_DIALOG_TEST_ID } from '../constants';
import { type Becoming, becomingOf, type BecomeQuestion, choiceOf, problemWith } from '../model/in-the-way';
import { UnitPages, UnitsOf } from './units-in-the-way';

const VALUE_SEPARATOR = ' / ';

interface BecomeDialogProps {
  readonly question: BecomeQuestion;
  readonly productName: string;
  readonly pending: boolean;
  readonly onAnswer: (becomes: readonly Becoming[]) => void;
  readonly onClose: () => void;
}

interface OldOptionProps {
  readonly option: OptionInTheWay;
  readonly choices: ComponentProps<typeof SelectField>['choices'];
  readonly chosen: string;
  readonly onChoose: (choice: string) => void;
}

function OldOption({ option, choices, chosen, onChoose }: OldOptionProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <li className="grid gap-2">
      <UnitsOf option={option} />
      <SelectField
        label={i18n._('catalog.become-question', { name: isolateName(option.name) })}
        value={chosen}
        choices={choices}
        onChange={onChoose}
      />
    </li>
  );
}

function useChoices({ combinations }: BecomeQuestion): OldOptionProps['choices'] {
  const { i18n } = useLingui();
  return combinations.map((values) => ({
    value: choiceOf(values),
    label: values.length === 0 ? i18n._('catalog.become-plain') : isolateName(values.join(VALUE_SEPARATOR)),
  }));
}

function WhatFollows({ question: { canLoseItsOptions, saysNewStartAtZero } }: Pick<BecomeDialogProps, 'question'>) {
  const { i18n } = useLingui();
  return (
    <>
      {canLoseItsOptions && <p className="text-sm">{i18n._('catalog.become-plain-takes')}</p>}
      {saysNewStartAtZero && <p className="text-sm">{i18n._('catalog.become-others-at-zero')}</p>}
      <p className="text-muted-foreground text-sm">{i18n._('catalog.become-advice')}</p>
    </>
  );
}

export function BecomeDialog({ question, productName, pending, onAnswer, onClose }: BecomeDialogProps): ReactNode {
  const { i18n } = useLingui();
  const [chosen, setChosen] = useState<ReadonlyMap<string, string>>(new Map());
  const [problemId, setProblemId] = useState<string | null>(null);
  const { old } = question;
  const choices = useChoices(question);
  const submit = (): void => {
    const problem = problemWith(question, chosen);
    setProblemId(problem);
    if (problem === null) onAnswer(becomingOf(question, chosen));
  };
  return (
    <Modal
      testId={BECOME_DIALOG_TEST_ID}
      title={i18n._('catalog.become-heading')}
      description={i18n._('catalog.become-body')}
      closeLabel={i18n._('catalog.cancel')}
      submit={{ label: i18n._('catalog.editor-save'), pending, onSubmit: submit }}
      onClose={onClose}
    >
      <ul className="grid gap-4">
        {old.map((option) => (
          <OldOption
            key={option.variantId}
            option={option}
            choices={choices}
            chosen={chosen.get(option.variantId) ?? ''}
            onChoose={(choice) => {
              setProblemId(null);
              setChosen(new Map([...chosen, [option.variantId, choice]]));
            }}
          />
        ))}
      </ul>
      {problemId !== null && <ErrorText>{i18n._(problemId)}</ErrorText>}
      <WhatFollows question={question} />
      <UnitPages inTheWay={old} productName={productName} />
    </Modal>
  );
}
