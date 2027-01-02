export type CostRight = 'edit' | 'correct';
export type ChangeRight = CostRight | 'pay';
export type RequireRight<Right extends string = CostRight> = (...anyOf: readonly Right[]) => void;
