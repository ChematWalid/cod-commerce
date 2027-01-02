import { type StoreScope, useRequestKey } from '@cod/plugin-merchant-shell/shell-api';
import type { AdjustStockBody } from '@cod/shared';
import { useState } from 'react';
import { adjustBodyOf, FIRST_ADJUST_FORM, recounting } from '../model/adjust-form';
import { useItemWrite } from './use-item-write';

interface AdjustTarget {
  readonly path: string;
  readonly bodyOf: (body: AdjustStockBody) => object;
}

interface Sending {
  readonly isComplete?: boolean;
  readonly onRefused?: (error: Error) => void;
}

export function useAdjust(scope: StoreScope | null, onClose: () => void, { path, bodyOf }: AdjustTarget) {
  const keyOf = useRequestKey();
  const [form, setForm] = useState(FIRST_ADJUST_FORM);
  const [isAsked, setIsAsked] = useState(false);
  const { save, isSaving, error } = useItemWrite(scope, 'inventory.adjusted', onClose);
  const body = adjustBodyOf(form);
  const fields = { form, hasProblem: isAsked && body === null, onChange: setForm };
  const send = ({ isComplete = true, onRefused }: Sending): void => {
    setIsAsked(true);
    if (body === null || !isComplete) return;
    const sent = bodyOf(body);
    save({ path, body: sent, idempotencyKey: keyOf(sent) }, onRefused);
  };
  const submit = (): void => {
    send({});
  };
  const countAgain = (): void => {
    setForm(recounting);
    setIsAsked(false);
  };
  return { fields, submit, send, countAgain, isAsked, isSaving, error };
}
