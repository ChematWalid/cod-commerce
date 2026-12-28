export interface PricedUnits {
  readonly units: number;
  readonly unitCost: number | null;
}

export interface StockTotal {
  readonly units: number;
  readonly value: bigint;
  readonly unitsWithoutPrice: number;
}

export interface InventoryTotals {
  readonly onShelf: StockTotal;
  readonly sellable: StockTotal;
  readonly atCarrier: StockTotal;
  readonly damaged: StockTotal;
}

export function totalOf(groups: readonly PricedUnits[]): StockTotal {
  return groups.reduce<StockTotal>(
    (total, { units, unitCost }) => ({
      units: total.units + units,
      value: total.value + BigInt(units) * BigInt(unitCost ?? 0),
      unitsWithoutPrice: total.unitsWithoutPrice + (unitCost === null ? units : 0),
    }),
    { units: 0, value: 0n, unitsWithoutPrice: 0 },
  );
}
