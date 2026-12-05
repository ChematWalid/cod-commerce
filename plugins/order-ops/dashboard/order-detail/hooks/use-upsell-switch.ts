import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { useRef, useState } from 'react';
import type { OfferOptionDto, OrderDetailDto } from '../dto';
import { changedStepOf, confirmStepOf, type SwitchStep, switchInputOf } from '../model/upsell';
import { editOrder } from '../writes';
import { useOrderWrite } from './use-order-write';

/** The Switch flow: ask (preview total), apply with that total, and on a changed total ask again with the fresh one. */
export function useUpsellSwitch(order: OrderDetailDto, scope: StoreScope | null, onStale: () => void) {
  const { i18n } = useLingui();
  const [step, setStep] = useState<SwitchStep | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const write = useOrderWrite({
    write: (asked: SwitchStep) => editOrder(scope, order.id, switchInputOf(order, asked) ?? {}),
    doneId: 'order-ops.upsell-switched',
    onDone: () => {
      setStep(null);
    },
    onRefused: (messageId, error) => {
      const fresh = step === null ? null : changedStepOf(step, error);
      if (fresh !== null) onStale();
      setStep(fresh);
      setFailure(fresh === null ? i18n._(messageId) : null);
    },
  });
  const ask = (option: OfferOptionDto, from: HTMLElement) => {
    trigger.current = from;
    setFailure(null);
    setStep(confirmStepOf(option));
  };
  return {
    step,
    failure,
    pending: write.isPending,
    ask,
    cancel: () => {
      setStep(null);
      trigger.current?.focus();
    },
    confirm: write.mutate,
  };
}

/** The Switch flow's state and handlers. */
export type UpsellSwitch = ReturnType<typeof useUpsellSwitch>;
