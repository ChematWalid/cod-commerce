import type { DispatchOrderView } from '@cod/shared';
import { useState } from 'react';
import { originsToChooseOf } from '../model/dispatch';

export function useOrigin(orders: readonly DispatchOrderView[]) {
  const [picked, setPicked] = useState<string>();
  const origins = originsToChooseOf(orders);
  const chosen = origins.find(({ id }) => id === picked) ?? origins.find(({ isDefault }) => isDefault);
  return { origins, locationId: (chosen ?? origins[0])?.id, choose: setPicked };
}
