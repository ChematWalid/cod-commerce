import { cartLineKeyOf, packContentsSchema, type PackedUnits } from '@cod/shared';
import { type LineDisplay, type PackedDisplay, parseLineDisplay, parsePackedDisplays } from '../cart/line-display';
import { logClientIssue } from '../log/client-issue';
import type { ChosenPack } from './pack-selection';
import { clampQuantity } from './quantity';

export const CART_STORAGE_KEY = 'cod.cart.v1';
export const MAX_CART_LINES = 50;

export interface CartLine {
  readonly variantId: string;
  readonly quantity: number;
  readonly contents?: readonly PackedUnits[];
  readonly packed?: readonly PackedDisplay[];
  readonly display?: LineDisplay;
}

export interface CartStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const VARIANT_ID_FORMAT = /^[1-9][0-9]{0,18}$/;

function isCartLine(value: unknown): value is CartLine {
  if (typeof value !== 'object' || value === null) return false;
  const { variantId, quantity } = value as Record<string, unknown>;
  return typeof variantId === 'string' && VARIANT_ID_FORMAT.test(variantId) && typeof quantity === 'number';
}

function cleanPack({ contents, packed }: CartLine): Pick<CartLine, 'contents' | 'packed'> {
  const parsed = packContentsSchema.safeParse(contents);
  if (!parsed.success) return {};
  const displays = parsePackedDisplays(packed);
  return { contents: parsed.data, ...(displays !== undefined && { packed: displays }) };
}

function cleanLine(line: CartLine): CartLine {
  const display = parseLineDisplay(line.display);
  return {
    variantId: line.variantId,
    quantity: clampQuantity(line.quantity),
    ...cleanPack(line),
    ...(display !== undefined && { display }),
  };
}

function parseLines(text: string): CartLine[] {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isCartLine).slice(0, MAX_CART_LINES).map(cleanLine);
}

export function cartLinesOf(text: string | null): CartLine[] {
  if (text === null) return [];
  try {
    return parseLines(text);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    logClientIssue('storefront.cart.unreadable', error);
    return [];
  }
}

export function readCart(storage: CartStorage): CartLine[] {
  return cartLinesOf(storage.getItem(CART_STORAGE_KEY));
}

const cartListeners = new Set<() => void>();

export function subscribeCart(listener: () => void): () => void {
  cartListeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    cartListeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function writeCart(storage: CartStorage, lines: readonly CartLine[]): CartLine[] {
  const kept = lines.slice(0, MAX_CART_LINES);
  storage.setItem(CART_STORAGE_KEY, JSON.stringify(kept));
  cartListeners.forEach((listener) => {
    listener();
  });
  return kept;
}

const hasKey =
  (key: string) =>
  (line: CartLine): boolean =>
    cartLineKeyOf(line) === key;

function together(stored: CartLine, added: CartLine): CartLine {
  return cleanLine({ ...stored, ...cleanLine(added), quantity: stored.quantity + added.quantity });
}

export function addToCart(storage: CartStorage, line: CartLine): CartLine[] {
  const lines = readCart(storage);
  const isSame = hasKey(cartLineKeyOf(line));
  const stored = lines.find(isSame);
  const others = lines.filter((candidate) => !isSame(candidate));
  return writeCart(storage, [...others, stored === undefined ? cleanLine(line) : together(stored, line)]);
}

export function updateQuantity(storage: CartStorage, key: string, quantity: number): CartLine[] {
  const lines = readCart(storage);
  const isEdited = hasKey(key);
  if (!lines.some(isEdited)) return lines;
  return writeCart(
    storage,
    lines.map((line) => (isEdited(line) ? { ...line, quantity: clampQuantity(quantity) } : line)),
  );
}

export function removeFromCart(storage: CartStorage, key: string): CartLine[] {
  const isRemoved = hasKey(key);
  return writeCart(
    storage,
    readCart(storage).filter((line) => !isRemoved(line)),
  );
}

export function choosePackAgain(storage: CartStorage, key: string, { contents, packed }: ChosenPack): CartLine[] {
  const lines = readCart(storage);
  const refused = lines.find(hasKey(key));
  if (refused === undefined) return lines;
  const chosen: CartLine = { ...refused, contents, packed };
  const isEqual = hasKey(cartLineKeyOf(chosen));
  const equal = lines.find((line) => line !== refused && isEqual(line));
  const kept = equal === undefined ? lines : lines.filter((line) => line !== equal);
  return writeCart(
    storage,
    kept.map((line) => (line === refused ? (equal === undefined ? chosen : together(equal, chosen)) : line)),
  );
}

export function browserCartStorage(): CartStorage | null {
  try {
    return window.localStorage;
  } catch (error) {
    logClientIssue('storefront.cart.storage_unavailable', error);
    return null;
  }
}

export function cartSnapshot(): string | null {
  return browserCartStorage()?.getItem(CART_STORAGE_KEY) ?? null;
}
