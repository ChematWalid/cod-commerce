import type { Clause } from './rule-form';

const FIRST_STRONG_ISOLATE = '⁨';
const LEFT_TO_RIGHT_ISOLATE = '⁦';
const POP_DIRECTIONAL_ISOLATE = '⁩';

/** A merchant's name set apart from the sentence around it, so a Latin name keeps its order inside Arabic text. */
export const isolateName = (text: string): string => `${FIRST_STRONG_ISOLATE}${text}${POP_DIRECTIONAL_ISOLATE}`;

/** A number or time kept in reading order inside right-to-left text. */
export const isolateLtr = (text: string): string => `${LEFT_TO_RIGHT_ISOLATE}${text}${POP_DIRECTIONAL_ISOLATE}`;

const CLAUSE_MESSAGE_IDS: Readonly<Record<Clause['kind'], string>> = {
  stores: 'distribution.clause-stores',
  wilayas: 'distribution.clause-wilayas',
  sources: 'distribution.clause-sources',
  total: 'distribution.clause-total',
};

/** What the sentence needs from the page: the language, and each stored value in words. */
export interface SentenceWords {
  readonly translate: (id: string, values: Record<string, string>) => string;
  /** "A, B or C" in the shown language. */
  readonly list: (items: readonly string[]) => string;
  /** One stored value as the shown language names it (a store, a wilaya, a source, an amount). */
  readonly valueOf: (kind: Clause['kind'], value: string) => string;
}

/** Separates the clauses of the sentence; an Arabic and a Latin sentence both read well with the dot. */
const CLAUSE_SEPARATOR = ' · ';

/** The conditions of a rule as one plain sentence, in the order of the clauses. */
export const sentenceOf = (clauses: readonly Clause[], words: SentenceWords): string =>
  clauses
    .map(({ kind, values }) =>
      words.translate(CLAUSE_MESSAGE_IDS[kind], {
        names: words.list(values.map((value) => words.valueOf(kind, value))),
      }),
    )
    .join(CLAUSE_SEPARATOR);
