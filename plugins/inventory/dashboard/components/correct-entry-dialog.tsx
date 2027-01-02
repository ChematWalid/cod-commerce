import { Modal, type StoreScope, TextField, useRequestKey } from '@cod/plugin-merchant-shell/shell-api';
import { INVENTORY_ROUTES, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { routeOf } from '../api';
import { DIALOG_TEST_ID } from '../constants';
import { useItemWrite } from '../hooks/use-item-write';
import { useWords } from '../hooks/use-words';
import { type CorrectableEntry, recordedNowWordsOf, typedUnitsOf } from '../model/correct-entry-form';
import { Problem } from './atoms';

interface CorrectEntryDialogProps {
  readonly scope: StoreScope | null;
  readonly entry: CorrectableEntry;
  readonly standing: number;
  readonly finalFocus: () => HTMLElement | true;
  readonly onClose: () => void;
}

function useCorrection({ scope, entry, standing, onClose }: CorrectEntryDialogProps) {
  const keyOf = useRequestKey();
  const [typed, setTyped] = useState<string | null>(null);
  const [isAsked, setIsAsked] = useState(false);
  const { save, isSaving, error } = useItemWrite(scope, 'inventory.units-corrected', onClose);
  const text = typed ?? String(standing);
  const answer = typedUnitsOf(text, standing);
  const submit = (): void => {
    setIsAsked(true);
    if ('errorId' in answer) return;
    const body = { recordedAt: entry.recordedAt, units: answer.units };
    save({ path: routeOf(INVENTORY_ROUTES.correctEntry, entry.id), body, idempotencyKey: keyOf(body) });
  };
  const errorId = isAsked && 'errorId' in answer ? answer.errorId : undefined;
  return { text, setTyped, errorId, submit, isSaving, error };
}

export function CorrectEntryDialog(props: CorrectEntryDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { say, language } = useWords();
  const { entry, standing, finalFocus, onClose } = props;
  const { text, setTyped, errorId, submit, isSaving, error } = useCorrection(props);
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('inventory.correct-units-of', { name: isolateName(entry.itemName) })}
      description={i18n._('inventory.correct-units-hint')}
      closeLabel={i18n._('inventory.cancel')}
      submit={{ label: i18n._('inventory.save'), pending: isSaving, onSubmit: submit }}
      finalFocus={finalFocus}
      onClose={onClose}
    >
      <TextField
        label={i18n._('inventory.units-came')}
        hint={say(recordedNowWordsOf(standing, language))}
        errorId={errorId}
        inputMode="numeric"
        autoComplete="off"
        dir="ltr"
        className="min-h-11"
        value={text}
        onChange={(event) => {
          setTyped(event.target.value);
        }}
      />
      <Problem error={error} />
    </Modal>
  );
}
