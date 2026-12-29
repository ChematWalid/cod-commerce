export interface PackChoice {
  readonly variantId: string;
  readonly unitsNeeded: number;
  readonly listPrice: number;
}

interface PositionFacts {
  readonly position: number;
  readonly productId: string;
  readonly quantity: number;
  readonly isOpen: boolean;
}

export interface PackPosition extends PositionFacts {
  readonly choices: readonly PackChoice[];
}

export interface PackChoiceRow extends PositionFacts {
  readonly choice: PackChoice | null;
}

export function positionsOf(rows: readonly PackChoiceRow[]): readonly PackPosition[] {
  const positions = new Map<number, PackPosition>();
  for (const { choice, ...facts } of rows) {
    const choices = positions.get(facts.position)?.choices ?? [];
    positions.set(facts.position, { ...facts, choices: choice === null ? choices : [...choices, choice] });
  }
  const canBePacked = [...positions.values()].every(({ choices }) => choices.length > 0);
  return canBePacked ? [...positions.values()] : [];
}
