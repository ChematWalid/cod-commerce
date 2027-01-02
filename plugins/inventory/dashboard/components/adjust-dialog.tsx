import { ErrorText, Modal } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, type Words } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { DIALOG_TEST_ID } from '../constants';
import { useStockAdjust } from '../hooks/use-stock-adjust';
import { AdjustFields } from './adjust-fields';
import { Problem, Said } from './atoms';
import { CountQuestions } from './count-questions';
import type { ItemDialogProps } from './dialog-props';
import { LocationPickField } from './location-pick';

interface RefusalProps {
  readonly error: unknown;
  readonly changed: Words | null;
}

function Refusal({ error, changed }: RefusalProps): ReactNode {
  if (changed === null) return <Problem error={error} />;
  return (
    <ErrorText>
      <Said words={changed} />
    </ErrorText>
  );
}

export function AdjustDialog(props: ItemDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { item, onClose } = props;
  const { fields, places, count, questions, changed, submit, isSaving, error } = useStockAdjust(props);
  const pending = isSaving || places.isUnready || count.isUnready;
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('inventory.adjust-title', { name: isolateName(item.name) })}
      description={i18n._('inventory.adjust-body')}
      closeLabel={i18n._('inventory.cancel')}
      submit={{ label: i18n._('inventory.save'), pending, onSubmit: submit }}
      onClose={onClose}
    >
      <div className="grid gap-4">
        <LocationPickField {...places} />
        <AdjustFields
          {...fields}
          receivedHintId="inventory.hint-received"
          afterId={count.isCount ? 'inventory.count-number' : undefined}
          price={item.price}
        >
          <CountQuestions {...questions} />
        </AdjustFields>
        <Refusal error={error} changed={changed} />
      </div>
    </Modal>
  );
}
