import type { DispatchOrderView } from '@cod/shared';
import { useState } from 'react';
import { originChoiceOf, originsToChooseOf } from '../model/dispatch';

export function useOrigin(orders: readonly DispatchOrderView[]) {
  const [picked, setPicked] = useState<string>();
  const origins = originsToChooseOf(orders);
  return { origins, ...originChoiceOf(origins, picked), choose: setPicked };
}
