export const everyLineHolds =
  (units: number) =>
  (_statement: string, [lineIds]: readonly [readonly unknown[]]): Promise<{ lineId: string; held: number }[]> =>
    Promise.resolve(lineIds.map((id) => ({ lineId: String(id), held: units })));
