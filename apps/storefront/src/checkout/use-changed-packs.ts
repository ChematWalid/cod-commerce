'use client';

import { asksToChooseAgain, type PublicQuote } from '@cod/shared';
import { useEffect } from 'react';
import { reloadPack } from '../client/pack-store';

export function useChangedPacks(quote: PublicQuote | null): void {
  useEffect(() => {
    const refused = quote?.lineProblems.filter(({ reason }) => asksToChooseAgain(reason)) ?? [];
    new Set(refused.map(({ variantId }) => variantId)).forEach(reloadPack);
  }, [quote]);
}
