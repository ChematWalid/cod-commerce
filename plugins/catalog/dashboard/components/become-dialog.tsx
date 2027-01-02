import { ErrorText, Modal, SelectField } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, type OptionInTheWay } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { BECOME_DIALOG_TEST_ID } from '../constants';
import { type Becoming, becomingOf, type BecomeQuestion } from '../model/in-the-way';
import { UnitPages, UnitsOf } from './units-in-the-way';

const VALUE_SEPARATOR = ' / ';

interface BecomeDialogProps {
  readonly question: BecomeQuestion;
  readonly productName: string;
  readonly onAnswer: (becomes: readonly Becoming[]) => void;
  readonly onClose: () => void;
}

interface OldOptionProps {
  readonly option: OptionInTheWay;
  readonly choices: ComponentProps<typeof SelectField>['choices'];
  readonly place: string;
  readonly onChoose: (place: string) => void;
}

function OldOption({ option, choices, place, onChoose }: OldOptionProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <li className="grid gap-2">
      <UnitsOf option={option} />
      <SelectField
        label={i18n._('catalog.become-question', { name: isolateName(option.name) })}
        value={place}
        choices={choices}
        onChange={onChoose}
      />
    </li>
  );
}

function useChoices({ combinations }: BecomeQuestion): OldOptionProps['choices'] {
  const { i18n } = useLingui();
  return combinations.map((values, index) => ({
    value: String(index),
    label: values.length === 0 ? i18n._('catalog.become-plain') : isolateName(values.join(VALUE_SEPARATOR)),
  }));
}

export function BecomeDialog({ question, productName, onAnswer, onClose }: BecomeDialogProps): ReactNode {
  const { i18n } = useLingui();
  const [chosen, setChosen] = useState<ReadonlyMap<string, string>>(new Map());
  const [isMissing, setIsMissing] = useState(false);
  const { old, saysNewStartAtZero } = question;
  const choices = useChoices(question);
  const submit = (): void => {
    const becomes = becomingOf(question, chosen);
    setIsMissing(becomes === null);
    if (becomes !== null) onAnswer(becomes);
  };
  return (
    <Modal
      testId={BECOME_DIALOG_TEST_ID}
      title={i18n._('catalog.become-heading')}
      description={i18n._('catalog.become-body')}
      closeLabel={i18n._('catalog.cancel')}
      submit={{ label: i18n._('catalog.editor-save'), pending: false, onSubmit: submit }}
      onClose={onClose}
    >
      <ul className="grid gap-4">
        {old.map((option) => (
          <OldOption
            key={option.variantId}
            option={option}
            choices={choices}
            place={chosen.get(option.variantId) ?? ''}
            onChoose={(place) => {
              setChosen(new Map([...chosen, [option.variantId, place]]));
            }}
          />
        ))}
      </ul>
      {isMissing && <ErrorText>{i18n._('catalog.become-missing')}</ErrorText>}
      {saysNewStartAtZero && <p className="text-sm">{i18n._('catalog.become-others-at-zero')}</p>}
      <p className="text-muted-foreground text-sm">{i18n._('catalog.become-advice')}</p>
      <UnitPages inTheWay={old} productName={productName} />
    </Modal>
  );
}
