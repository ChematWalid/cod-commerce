'use client';

import { type PackedUnits, type PackPicks, positionStatesOf, type StorefrontPack } from '@cod/shared';
import { useCallback, useMemo, useState } from 'react';
import type { ShopPositionState } from './pack-selection';

export type PickUnits = (position: number, units: readonly PackedUnits[]) => void;

export interface PackPicking {
  readonly states: readonly ShopPositionState[];
  readonly pick: PickUnits;
}

const NO_PICKS: PackPicks = {};

export function usePackPicks(pack: StorefrontPack | null): PackPicking {
  const [picks, setPicks] = useState(NO_PICKS);
  const states = useMemo(() => positionStatesOf(pack?.positions ?? [], picks), [pack, picks]);
  const pick = useCallback<PickUnits>((position, units) => {
    setPicks((before) => ({ ...before, [position]: units }));
  }, []);
  return { states, pick };
}
