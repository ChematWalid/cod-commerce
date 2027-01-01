export interface MonthlySalary {
  readonly memberId: string;
  readonly amount: number;
}

export const salariesLeft = (salaries: readonly MonthlySalary[], bookedOf: ReadonlyMap<string, number>): number =>
  salaries.reduce((sum, { memberId, amount }) => sum + Math.max(amount - (bookedOf.get(memberId) ?? 0), 0), 0);
