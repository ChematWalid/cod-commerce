import { fetchForStore, readRequestToken, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { ordersRequest } from '../api';
import type { PreConfirmDto, PreConfirmWarningDto } from '../dto';
import { warningsToAskAbout } from '../model/pre-confirm';

export interface ConfirmCheck {
  readonly checking: boolean;
  readonly warnings: readonly PreConfirmWarningDto[];
  readonly start: () => void;
  readonly confirmAnyway: () => Promise<boolean>;
  readonly close: () => void;
}

interface OrderToConfirm {
  readonly scope: StoreScope | null;
  readonly orderId: string;
  readonly confirm: (hasSeenWarnings: boolean) => Promise<boolean>;
}

export function useConfirmCheck({ scope, orderId, confirm }: OrderToConfirm): ConfirmCheck {
  const [warnings, setWarnings] = useState<readonly PreConfirmWarningDto[]>([]);
  const lookAhead = useMutation({
    mutationFn: ({ channelToken }: StoreScope) =>
      fetchForStore(channelToken, readRequestToken, () =>
        ordersRequest<PreConfirmDto>(`/orders/${orderId}/pre-confirm`),
      ),
    onSuccess: (answer) => {
      const found = warningsToAskAbout(answer);
      if (found.length === 0) void confirm(false);
      else setWarnings(found);
    },
    onError: () => {
      void confirm(false);
    },
  });
  return {
    checking: lookAhead.isPending,
    warnings,
    start: () => {
      if (scope !== null && !lookAhead.isPending) lookAhead.mutate(scope);
    },
    confirmAnyway: () => confirm(true),
    close: () => {
      setWarnings([]);
    },
  };
}
