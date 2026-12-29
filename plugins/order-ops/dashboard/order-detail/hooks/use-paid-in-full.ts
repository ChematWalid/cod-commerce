import { useState } from 'react';
import type { OrderDetailDto } from '../dto';
import { mayRecordAcceptance } from '../model/acceptance';

export function usePaidInFull(order: Pick<OrderDetailDto, 'acceptance' | 'allowedActions'>, onRecord: () => void) {
  const [answer, setAnswer] = useState<'yes' | 'no' | null>(null);
  return {
    isAsked: !order.acceptance && answer !== 'yes',
    isAnswered: answer === 'yes',
    isRefused: answer === 'no',
    yes: (): void => {
      setAnswer('yes');
    },
    no: (): void => {
      if (mayRecordAcceptance(order)) onRecord();
      else setAnswer('no');
    },
  };
}

export type PaidInFull = ReturnType<typeof usePaidInFull>;
