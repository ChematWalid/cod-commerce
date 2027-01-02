import type { ReturnKind } from '@cod/shared';
import {
  type GoodsEnd,
  type GoodsLine,
  type GoodsOrder,
  type GoodsReturn,
  PROCESSED_AT,
  type ReturnedLine,
  type WentBack,
} from './order-goods-rows';

type Place = 'carrier' | 'buyer' | 'shelf' | 'damaged' | 'missing' | 'written-off' | 'lost';
type Event =
  'deliver' | 'refuse' | 'return' | 'settle' | 'reverse' | 'correct' | 'cancel' | 'lose' | 'come-back' | 'unheard';

interface Unit {
  readonly line: number;
  readonly variantId: string;
  place: Place;
  isSold: boolean;
}

interface CameBack {
  readonly kind: ReturnKind;
  readonly units: readonly Unit[];
  readonly wasSold: ReadonlySet<Unit>;
  isReversed: boolean;
}

const COSTS = { '7': 901, '8': 40_009 } as const;
const PLACES = {
  shelf: 'restocked',
  damaged: 'damaged',
  missing: 'missing',
  'written-off': 'writtenOff',
} as const satisfies Partial<Record<Place, keyof WentBack>>;
type ReturnedPlace = keyof typeof PLACES;
const put = (unit: Unit, place: Place, isSold: boolean): void => {
  unit.place = place;
  unit.isSold = isSold;
};
const isReturnedPlace = (place: Place): place is ReturnedPlace => place in PLACES;

export class GoodsHistory {
  static readonly EVENTS = 10;
  readonly seen = new Set<Event>();
  private readonly lines: readonly Omit<GoodsLine, 'accepted'>[];
  private readonly units: readonly Unit[];
  private readonly returns: CameBack[] = [];
  private end: GoodsEnd = 'away';
  private isCancelled = false;
  private isAcceptedInPart = false;
  private readonly refused = new Set<Unit>();
  private readonly inBooks: Pick<GoodsOrder, 'hasNoMoves' | 'outQty'>;

  constructor(private readonly upTo: (most: number) => number) {
    this.lines = Array.from({ length: 1 + upTo(2) }, () => ({
      ...{ variantId: upTo(2) === 0 ? '8' : '7', quantity: 1 + upTo(3), isPacked: upTo(2) === 0 },
    }));
    this.units = this.lines.flatMap(({ variantId, quantity }, index) =>
      Array.from({ length: quantity }, (): Unit => ({ line: index + 1, variantId, place: 'carrier', isSold: false })),
    );
    this.inBooks = upTo(2) === 0 ? this.unheard() : {};
  }

  lived(): this {
    this.parcelEnds();
    if (this.upTo(2) === 0) {
      this.corrected();
      this.parcelEnds();
    }
    return this;
  }

  goneForGood(): number {
    return this.units
      .filter(({ place, isSold }) => place !== 'shelf' && (isSold || (place !== 'carrier' && place !== 'missing')))
      .reduce((sum, { variantId }) => sum + (variantId === '7' ? COSTS['7'] : COSTS['8']), 0);
  }

  rows(): GoodsOrder {
    const lines = this.lines.map((line, index) => {
      const refused = this.units.filter((unit) => unit.line === index + 1 && this.refused.has(unit)).length;
      return this.isAcceptedInPart ? { ...line, accepted: line.quantity - refused } : line;
    });
    const { end, isCancelled } = this;
    return {
      ...this.inBooks,
      lines,
      end,
      isCancelled,
      costs: COSTS,
      returns: this.returns.map((came) => this.returnRow(came)),
    };
  }

  private unheard(): Pick<GoodsOrder, 'hasNoMoves' | 'outQty'> {
    this.seen.add('unheard');
    return { hasNoMoves: true, ...(this.upTo(1) === 0 ? { outQty: 0 } : {}) };
  }

  private parcelEnds(): void {
    const turn = this.upTo(9);
    if (turn === 0) return;
    if (turn <= 5) this.delivered();
    else if (turn <= 7) this.cameBackUndelivered();
    else this.lost();
  }

  private delivered(): void {
    this.seen.add('deliver');
    this.end = this.upTo(4) === 0 ? 'marked-delivered' : 'delivered';
    for (const unit of this.units) put(unit, 'buyer', true);
    if (this.upTo(1) === 1) this.refusedInPart();
    for (let round = this.upTo(2); round > 0; round -= 1) {
      const withBuyer = this.some(this.units.filter(({ place, isSold }) => isSold && place === 'buyer'));
      const handedBackToo = this.upTo(2) === 0 ? this.stillRefused() : [];
      this.returned(this.upTo(2) === 0 ? 'exchange' : 'after-delivery', [...withBuyer, ...handedBackToo]);
    }
    if (this.upTo(1) === 1) this.returned('refused', this.stillRefused());
  }

  private refusedInPart(): void {
    this.seen.add('refuse');
    this.isAcceptedInPart = true;
    for (const unit of this.some(this.units)) {
      put(unit, 'carrier', false);
      this.refused.add(unit);
    }
  }

  private stillRefused(): Unit[] {
    return [...this.refused].filter(({ place }) => place === 'carrier');
  }

  private cameBackUndelivered(): void {
    this.seen.add('come-back');
    this.end = 'returned';
    if (this.upTo(4) > 0) this.returned('undelivered', this.units);
  }

  private lost(): void {
    this.seen.add('lose');
    if (this.upTo(1) === 1) {
      this.seen.add('cancel');
      this.isCancelled = true;
    }
    this.end = 'lost';
    for (const unit of this.units) unit.place = 'lost';
  }

  private returned(kind: ReturnKind, units: readonly Unit[]): void {
    if (units.length === 0) return;
    this.seen.add('return');
    const wasSold = new Set(units.filter(({ isSold }) => isSold));
    const came: CameBack = { kind, units, wasSold, isReversed: false };
    this.returns.push(came);
    for (const variantId of ['7', '8']) this.sortedOut(units.filter((unit) => unit.variantId === variantId));
    if (this.upTo(4) === 0) this.reversed(came);
  }

  private sortedOut(units: readonly Unit[]): void {
    const soldFirst = [...units].sort((left, right) => Number(right.isSold) - Number(left.isSold));
    const missing = soldFirst.slice(0, this.upTo(2) === 0 ? this.upTo(soldFirst.length) : 0);
    for (const unit of soldFirst) {
      unit.place = this.upTo(1) === 0 ? 'shelf' : 'damaged';
      if (missing.includes(unit)) unit.place = 'missing';
    }
    for (const unit of missing.reverse()) {
      if (this.upTo(1) === 0) return;
      this.seen.add('settle');
      unit.place = (['shelf', 'damaged', 'written-off'] as const)[this.upTo(2)] ?? 'shelf';
    }
  }

  private reversed(came: CameBack): void {
    if (came.isReversed) return;
    this.seen.add('reverse');
    came.isReversed = true;
    for (const unit of came.units) unit.place = came.wasSold.has(unit) ? 'buyer' : 'carrier';
  }

  private corrected(): void {
    this.seen.add('correct');
    for (const came of this.returns) this.reversed(came);
    this.refused.clear();
    this.end = 'away';
    this.isAcceptedInPart = false;
    this.isCancelled = false;
    for (const unit of this.units) put(unit, 'carrier', false);
  }

  private returnRow(came: CameBack): GoodsReturn {
    const units = this.lines.flatMap((_line, index): ReturnedLine[] => {
      const ofLine = came.units.filter(({ line }) => line === index + 1);
      const refused = came.kind === 'refused' ? 0 : ofLine.filter((unit) => this.refused.has(unit)).length;
      return ofLine.length === 0 ? [] : [{ line: index + 1, quantity: ofLine.length, refused }];
    });
    const went: Record<string, WentBack> = {};
    const placeIn = this.placesOf(came);
    for (const unit of came.units) {
      const place = placeIn.get(unit) ?? 'shelf';
      const figures = went[unit.variantId] ?? {};
      went[unit.variantId] = { ...figures, [PLACES[place]]: (figures[PLACES[place]] ?? 0) + 1 };
    }
    return {
      kind: came.kind,
      units,
      went,
      ...(came.isReversed ? ({ state: 'reversed', reversedAt: PROCESSED_AT } as const) : {}),
    };
  }

  private placesOf({ units, isReversed }: CameBack): ReadonlyMap<Unit, ReturnedPlace> {
    const places = new Map<Unit, ReturnedPlace>();
    for (const unit of units) if (!isReversed && isReturnedPlace(unit.place)) places.set(unit, unit.place);
    return places;
  }

  private some(units: readonly Unit[]): Unit[] {
    return units.filter(() => this.upTo(1) === 1);
  }
}
