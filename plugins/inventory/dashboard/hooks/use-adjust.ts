import { useRequestKey } from '@cod/plugin-merchant-shell/shell-api';
import { INVENTORY_ROUTES } from '@cod/shared';
import { useState } from 'react';
import { routeOf } from '../api';
import type { ItemDialogProps } from '../components/dialog-props';
import { adjustBodyOf, answering, FIRST_ADJUST_FORM, isAnswered, recounting } from '../model/adjust-form';
import { isCountRefused, shelfChangedWords } from '../model/errors';
import { atLocation, shelfAt } from '../model/locations';
import { useCount } from './use-count';
import { useItemWrite } from './use-item-write';
import { useLocationPick } from './use-locations';

export function useAdjust({ scope, held, item, onClose }: ItemDialogProps) {
  const keyOf = useRequestKey();
  const [form, setForm] = useState(FIRST_ADJUST_FORM);
  const [isAsked, setIsAsked] = useState(false);
  const [before, setBefore] = useState<number | undefined>(undefined);
  const places = useLocationPick(scope, held);
  const count = useCount(scope, { itemId: item.id, reason: form.reason, places });
  const onHand = count.isCount ? count.view.onHand : shelfAt(item, places.location);
  const { save, isSaving, error } = useItemWrite(scope, 'inventory.adjusted', onClose, (refusal) => {
    if (!isCountRefused(refusal)) return;
    setBefore(onHand);
    setForm(recounting);
    setIsAsked(false);
    count.readAgain();
  });
  const body = adjustBodyOf(form);
  const submit = (): void => {
    setIsAsked(true);
    if (body === null || !isAnswered(form, count.view.questions)) return;
    const sent = atLocation(body, places.location);
    save({ path: routeOf(INVENTORY_ROUTES.adjust, item.id), body: sent, idempotencyKey: keyOf(sent) });
  };
  const pick = (locationId: string): void => {
    places.pick(locationId);
    setForm({ ...form, answers: {} });
  };
  return {
    ...{ form, setForm, submit, isSaving, error, count, onHand },
    places: { ...places, pick },
    fields: { form, hasProblem: isAsked && body === null, onChange: setForm },
    questions: {
      ...{ count, answers: form.answers, isAsked },
      onAnswer: (shipmentId: string, isCounted: boolean): void => {
        setForm(answering(form, shipmentId, isCounted));
      },
    },
    changed: shelfChangedWords(error, before, onHand),
  };
}
