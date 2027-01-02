import { INVENTORY_ROUTES } from '@cod/shared';
import { useState } from 'react';
import { routeOf } from '../api';
import type { ItemDialogProps } from '../components/dialog-props';
import { answering, isAnswered } from '../model/adjust-form';
import { isCountRefused, shelfChangedWords } from '../model/errors';
import { atLocation, shelfAt } from '../model/locations';
import { useAdjust } from './use-adjust';
import { useCount } from './use-count';
import { useLocationPick } from './use-locations';

export function useStockAdjust({ scope, held, item, onClose }: ItemDialogProps) {
  const [before, setBefore] = useState<number | undefined>(undefined);
  const places = useLocationPick(scope, held);
  const { fields, send, countAgain, isAsked, isSaving, error } = useAdjust(scope, onClose, {
    path: routeOf(INVENTORY_ROUTES.adjust, item.id),
    bodyOf: (body) => atLocation(body, places.location),
  });
  const { form, onChange } = fields;
  const count = useCount(scope, { itemId: item.id, reason: form.reason, places });
  const onHand = count.isCount ? count.view.onHand : shelfAt(item, places.location);
  const onRefused = (refusal: Error): void => {
    if (!isCountRefused(refusal)) return;
    setBefore(onHand);
    countAgain();
    count.readAgain();
  };
  return {
    ...{ isSaving, error, count },
    fields: { ...fields, onHand: count.isUnready ? undefined : onHand },
    places: {
      ...places,
      pick: (locationId: string): void => {
        places.pick(locationId);
        onChange({ ...form, answers: {} });
      },
    },
    questions: {
      ...{ count, answers: form.answers, isAsked },
      onAnswer: (shipmentId: string, isCounted: boolean): void => {
        onChange(answering(form, shipmentId, isCounted));
      },
    },
    changed: shelfChangedWords(error, before, onHand),
    submit: (): void => {
      send({ isComplete: isAnswered(form, count.view.questions), onRefused });
    },
  };
}
