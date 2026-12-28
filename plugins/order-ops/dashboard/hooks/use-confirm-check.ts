import { fetchForStore, readRequestToken, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useMutation } from '@tanstack/react-query';
import { useLingui } from '@lingui/react';
import { isolateLtr } from '@cod/shared';
import { toast } from '@vendure/dashboard';
import { useEffect, useRef, useState } from 'react';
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
  readonly orderNumber: string | null;
  readonly confirm: (hasSeenWarnings: boolean) => Promise<boolean>;
}

function useIsShown(): { readonly current: boolean } {
  const isShown = useRef(true);
  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
    };
  }, []);
  return isShown;
}

export function useConfirmCheck({ scope, orderId, orderNumber, confirm }: OrderToConfirm): ConfirmCheck {
  const { i18n } = useLingui();
  const isShown = useIsShown();
  const [warnings, setWarnings] = useState<readonly PreConfirmWarningDto[]>([]);
  const lookAhead = useMutation({
    mutationFn: ({ channelToken }: StoreScope) =>
      fetchForStore(channelToken, readRequestToken, () =>
        ordersRequest<PreConfirmDto>(`/orders/${orderId}/pre-confirm`),
      ),
    onSuccess: (answer) => {
      const found = warningsToAskAbout(answer);
      if (found.length === 0) void confirm(false);
      else if (isShown.current) setWarnings(found);
      else toast.warning(i18n._('order-ops.warn-not-confirmed', { order: isolateLtr(orderNumber ?? orderId) }));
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
