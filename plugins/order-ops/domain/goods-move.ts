export type GoodsMove = 'left' | 'back';

const STATES_WITH_GOODS_GONE: ReadonlySet<string> = new Set(['Shipped', 'Delivered']);

export function goodsMoveOf(fromState: string, toState: string): GoodsMove | null {
  const wereGone = STATES_WITH_GOODS_GONE.has(fromState);
  if (!wereGone && STATES_WITH_GOODS_GONE.has(toState)) return 'left';
  if (wereGone && toState === 'Cancelled') return 'back';
  return null;
}
