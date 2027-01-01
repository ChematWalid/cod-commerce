import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { useState } from 'react';
import type { OrderDetailDto } from '../dto';
import { lacksAcceptanceKey } from '../model/acceptance';

export function usePaidInFull(
  scope: StoreScope | null,
  { acceptance }: Pick<OrderDetailDto, 'acceptance'>,
  onRecord: () => void,
) {
  const held = useHeldPermissions(scope);
  const [answer, setAnswer] = useState<'yes' | 'no' | null>(null);
  return {
    isAsked: !acceptance && answer !== 'yes',
    isAnswered: answer === 'yes',
    isRefused: answer === 'no',
    yes: (): void => {
      setAnswer('yes');
    },
    no: (): void => {
      if (lacksAcceptanceKey(held, { acceptanceId: null })) setAnswer('no');
      else onRecord();
    },
  };
}

export type PaidInFull = ReturnType<typeof usePaidInFull>;
