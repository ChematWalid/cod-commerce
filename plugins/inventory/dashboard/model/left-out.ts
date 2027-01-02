import {
  isolateLtr,
  MONEY_MAX_DZD,
  separatorOf,
  STOCK_QUANTITY_MAX,
  type StockSheetProblem,
  type Words,
} from '@cod/shared';
import { beingSentWords, inDoubtWords, packWords, unconfirmedWords, unfinishedWords, waitingWords } from './errors';

type WordsOf = (problem: StockSheetProblem, language: string) => Words;

const namesOf = ({ products = [] }: StockSheetProblem): string[] => products.map(({ name }) => name);

const upTo =
  (id: string, max: number): WordsOf =>
  () => ({ id, values: { max } });

const WORDS_OF_PROBLEM: Readonly<Record<StockSheetProblem['problem'], WordsOf>> = {
  'not-found': () => ({ id: 'inventory.row-not-found' }),
  'sku-ambiguous': () => ({ id: 'inventory.row-sku-ambiguous' }),
  'named-twice': () => ({ id: 'inventory.row-named-twice' }),
  pack: (problem, language) => packWords(namesOf(problem), separatorOf(language)),
  'not-a-whole-number': ({ column = 'quantity' }) => ({
    id: 'inventory.row-not-a-whole-number',
    values: { column: isolateLtr(column) },
  }),
  quantity: upTo('inventory.row-quantity', STOCK_QUANTITY_MAX),
  'low-quantity': upTo('inventory.row-low-quantity', STOCK_QUANTITY_MAX),
  price: upTo('inventory.row-price', MONEY_MAX_DZD),
  'order-being-sent': ({ orderNumber = null }) => beingSentWords(orderNumber),
  'order-waiting': ({ orderNumber = null }) => waitingWords(orderNumber),
  'order-in-doubt': ({ orderNumber = null }) => inDoubtWords(orderNumber),
  'order-unconfirmed': ({ orderNumber = null }) => unconfirmedWords(orderNumber),
  'shipment-unfinished': ({ orderNumber = null }) => unfinishedWords(orderNumber),
  'stock-moved': () => ({ id: 'inventory.row-stock-moved' }),
  'held-elsewhere': () => ({ id: 'inventory.row-held-elsewhere' }),
  'location-not-found': () => ({ id: 'inventory.row-location-not-found' }),
  'location-ambiguous': () => ({ id: 'inventory.row-location-ambiguous' }),
  'figures-differ': () => ({ id: 'inventory.row-figures-differ' }),
};

export const leftOutWordsOf: WordsOf = (problem, language) => WORDS_OF_PROBLEM[problem.problem](problem, language);
