import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { BUSINESS_TIME_ZONE, type CarrierCashView, dayOf, FINANCE_ROUTES, isolateName } from '@cod/shared';
import { useState } from 'react';
import {
  collectionBodyOf,
  type CollectionForm,
  type Direction,
  directionOf,
  draftOf,
  emptyCollectionOn,
  mayRecord,
  problemsOf,
} from '../model/collection-form';
import { useHomeWallet } from './use-home-wallet';
import { useWorkedOut } from './use-worked-out';

const todayHere = (): string => dayOf(new Date(), BUSINESS_TIME_ZONE);

export function useCollectionForm(scope: StoreScope | null, carrier: CarrierCashView, onClose: () => void) {
  const [openedOn] = useState(todayHere);
  const [form, setForm] = useState(() => emptyCollectionOn(openedOn));
  const [direction, setDirection] = useState<Direction | null>(null);
  const wallet = useHomeWallet(scope, form.walletId);
  const problems = problemsOf(form);
  const {
    draft,
    isReady: isWorkedOut,
    ...worked
  } = useWorkedOut(scope, carrier, {
    draftOf: (facts) => draftOf(form, facts, direction),
    isValid: Object.keys(problems).length === 0,
    saved: { id: 'finance.collection-recorded', values: { name: isolateName(carrier.name) } },
    onSaved: onClose,
  });
  const { preview, isCurrent, saving } = worked;
  const now = directionOf(preview);
  if (isCurrent && now !== direction) setDirection(now);
  const isReady = isWorkedOut && wallet.isChosen && preview !== undefined && mayRecord(preview, form.note);
  const record = (): void => {
    if (!isReady) return;
    const body = collectionBodyOf(draft, preview, { ...form, walletId: wallet.walletId }, todayHere());
    saving.save({ path: FINANCE_ROUTES.collections, body });
  };
  const change = (patch: Partial<CollectionForm>): void => {
    setForm((last) => ({ ...last, ...patch }));
    saving.forgetError();
  };
  return { ...worked, openedOn, form, change, wallet, problems, isReady, record };
}

export type CollectionState = ReturnType<typeof useCollectionForm>;
