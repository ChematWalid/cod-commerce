import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { AdjustStockBody } from '@cod/shared';
import { useState } from 'react';
import { adjustBodyOf, FIRST_ADJUST_FORM } from '../model/adjust-form';
import { useItemWrite } from './use-item-write';
import { useRequestKey } from './use-request-key';

interface AdjustTarget {
  readonly path: string;
  readonly bodyOf: (body: AdjustStockBody) => object;
}

export function useAdjust(scope: StoreScope | null, onClose: () => void, { path, bodyOf }: AdjustTarget) {
  const keyOf = useRequestKey();
  const [form, setForm] = useState(FIRST_ADJUST_FORM);
  const [isAsked, setIsAsked] = useState(false);
  const { save, isSaving, error } = useItemWrite(scope, 'inventory.adjusted', onClose);
  const body = adjustBodyOf(form);
  const fields = { form, hasProblem: isAsked && body === null, onChange: setForm };
  const submit = (): void => {
    setIsAsked(true);
    if (body === null) return;
    const sent = bodyOf(body);
    save({ path, body: sent, idempotencyKey: keyOf(sent) });
  };
  return { fields, submit, isSaving, error };
}
